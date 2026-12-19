# PostgreSQL backup and recovery

Use PostgreSQL client tools and existing encrypted storage. No extra services are needed. Run from the repository root with Node.js 22.14+ and PostgreSQL client tools matching the source server major version. Use a restore server of the same supported major version. PostgreSQL reads a consistent snapshot through pg_dump while the application can continue to write. For a release rollback point, quiesce writers first. See the [pg_dump reference](https://www.postgresql.org/docs/current/app-pgdump.html) and [pg_restore reference](https://www.postgresql.org/docs/current/app-pgrestore.html).

## Backup routine

- Take a backup before each data-bearing release and daily while the preview contains data you need. Use the existing scheduler if automating. Check the exit status and archive age. A daily schedule can lose up to a day of writes if a newer valid snapshot is unavailable.
- Store archives and checksums together in a private encrypted directory outside the repository. Keep seven daily copies and the last pre-release backup, subject to available space. Keep a second copy on separate existing encrypted storage if available. A checksum detects corruption. It does not authenticate an archive or encrypt it.
- Track the timestamp, application Git revision, source PostgreSQL major, archive directory and migration state with the backup. Run the restore rehearsal periodically and record time to restore. A successful dump alone does not verify recoverability.

## Create a backup

Configure the source through libpq environment variables or a local libpq service profile. Set PGDATABASE explicitly to the plain database name. Use a restricted backup credential with read access to all schema objects and migration history. Use a protected libpq password file or inject credentials from a secret manager. Avoid URI arguments containing passwords. Use a direct connection with hostname verification for hosted PostgreSQL. Confirm the endpoint and role before running. Keep this job outside CI.

```sh
node ops/backup/postgres.mjs backup /private/backups/devorbit-2026-12-19 neondb
```

The archive directory must be new. Keep database.dump and database.sha256. A missing checksum indicates an incomplete backup. Only restore archives from trusted sources. The dump captures one database. PostgreSQL roles, provider secrets and Render settings require separate recovery procedures.

## Restore and roll back

1. Get release owner approval and stop writers, including workers and the preview service. Record the running revision and take a final safety backup of the current database if it is reachable. Keep it intact through recovery.
2. If the previous application supports the current schema, redeploy that reviewed commit with the current database. If the schema is incompatible, restore the backup matching the previous commit. Rolling back to a snapshot loses changes made after that snapshot. Reconcile those changes before resuming normal writes.
3. Provision a separate, empty database within the existing free allocation. Keep other clients disconnected from this destination. Check PGHOST, PGUSER and PGDATABASE before running. The target name must match PGDATABASE, even when using a service profile.

   ```sh
   node ops/backup/postgres.mjs restore /private/backups/devorbit-2026-12-19 devorbit_recovery
   ```

4. Restore uses one transaction and applies objects under the restore role. Original ownership and grants are skipped so the archive can move across installations. Reapply the reviewed runtime grants, including access to application tables and exclusion from Prisma migration history. Keep the migration and runtime roles separate. Verify Prisma migration status, expected data and application behavior with the previous revision before switching Render to the recovered database and manually deploying. Check health, sign-in and a controlled write before reopening access.
5. If the switch fails, pause access and reassess using the retained original database and safety backup. Keep the original database and archives until recovery is accepted.

## Neon Free schedule on Windows

Neon Free does not include native scheduled backups. Use Windows Task Scheduler under the same signed-in user that owns the archive. See the [Neon plan limits](https://neon.com/docs/introduction/plans#snapshots).

Store a reviewed copy of windows-backup.ps1 outside the checkout in a directory restricted to the operator and SYSTEM. Place source.json there with the direct Neon host and the names neondb and devorbit_backup. Provision that role with read access to the application tables and Prisma migration history. Store its password as a PowerShell credential using Export-Clixml in the same private directory. Provide the public CA roots in roots.pem and PostgreSQL 18 tools on the task account's PATH.

Schedule the following command daily at 02:00 local time and enable StartWhenAvailable. Run it as the same interactive user. A missed run can only catch up while Windows is running and this account is signed in.

```powershell
pwsh -NoProfile -NonInteractive -File "<private directory>\windows-backup.ps1" -Operation Backup -Store "<private directory>"
```

The task writes only Windows DPAPI-encrypted SQL archives. It keeps seven successful runs and fails if a SQL dump exceeds 128 MiB. Monitor Task Scheduler's last result and the timestamp of the latest archive. DPAPI binds recovery to this user and computer profile. Plan a separately protected off-device copy if recovery after machine loss is required.

To verify an archive, create an empty, disposable loopback database called devorbit_<16 hex digits>_restore_test. Set PGHOST to 127.0.0.1 and set PGPORT, PGDATABASE, PGUSER and PGPASSWORD for that local database. Run the same script with -Operation Restore, the exact encrypted filename in -Archive, and the database name in -Target. The verifier drops Neon's physical pg_attver column settings from the schema statements for compatibility with stock PostgreSQL. It leaves the encrypted archive and restored rows intact. Validate migration and table counts without printing application rows. Remove the disposable database after verification. The live service requires no change for this drill.

## Isolated rehearsal

After generating Prisma and building both apps, use Node with only TEST_DATABASE_URL set to a loopback PostgreSQL test database ending in _test. Supply credentials for a local test role with CREATEDB on that cluster. Keep ports 4000 and 13080 clear.

```sh
node ops/backup/rehearse.mjs
```

The script creates two uniquely named test databases, migrates and seeds the first, then captures its backup. It rejects a wrong target, a nonempty target, an overwrite and an invalid checksum. It simulates a release that changes a row and the schema, restores the prior snapshot into the second database and checks the relationships, deletion constraint and migration state. It starts the compiled preview against the restored database using the existing loopback smoke test. The candidate is checked for preservation before the script cleans up its own temporary databases and archive. This rehearses data rollback with the current reviewed build and a simulated incompatible release. Live Render redeploy and Neon recovery are operator steps.
