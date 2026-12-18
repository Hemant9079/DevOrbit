# Single-host staging

Use a trusted host with Linux containers, Docker Compose 2.24+ and Node 22.14+. Run from the repository root. No provider account is required for startup. Use a private checkout outside cloud sync for real credentials. Restrict access to the host account and Docker daemon.

## First start

```sh
node ops/staging/secrets.mjs
docker compose config --quiet
docker compose up --build --detach --wait --wait-timeout 180
node ops/staging/smoke.mjs
```

Open http://127.0.0.1:3300. The smoke test checks port bindings, process users, migration history, CSS, health, authentication, origin enforcement and private route exclusions. It makes no provider calls. Sign-in needs a configured OAuth provider.

The generator refuses to replace ops/staging/.env.secrets. Back up both files securely. On Windows, restrict the directory with host ACLs. For managed secrets, supply two distinct lowercase hex strings of at least 64 characters in files readable by the corresponding container users. Use separate staging credentials. Compose mounts these files at runtime. The database bootstrap runs only on an empty volume. Replacing a file alone does not rotate a database password.

## Configuration

Defaults are shown in [.env.example](.env.example). For overrides copy it to ops/staging/.env and set COMPOSE_ENV_FILES=ops/staging/.env in your shell before all Compose and smoke commands. Keep STAGING_PORT and STAGING_ORIGIN consistent. The API uses the exact browser origin for write protection and OAuth callbacks.

For a remote staging host, first configure a restricted HTTPS reverse proxy on the same host pointing at 127.0.0.1:3300. Preserve Host and Origin. Set STAGING_ORIGIN to the public HTTPS origin without a path. Register the matching /api/auth/github/callback or /api/auth/google/callback. Set only the chosen provider's client ID and secret from [the API example](../../apps/api/.env.example) in the ignored ops/staging/.env.api file. Keep this file private. Avoid printing resolved Compose configuration. Leave worker, monitoring, cloud and AI credentials unset. The web image builds with a fixed internal API address. Rebuild it if service DNS changes.

## Updates and recovery

Before an update, back up the database and verify the backup on a separate host. Stop application traffic during incompatible migrations. Run the same Compose up and smoke commands again without regenerating secrets. PostgreSQL uses the project volume pgdata. The one-shot migrate service must exit successfully before API startup. Check docker compose ps -a and inspect restricted service logs on failure. The health endpoint checks HTTP availability only.

Use docker compose down to stop and preserve data. Never add --volumes on staging. For rollback, rebuild the last verified revision only if its schema is compatible. Otherwise restore the matching backup into a separate volume and verify before switching traffic. Provisioning, TLS, provider verification and recovery drills remain operator tasks.
