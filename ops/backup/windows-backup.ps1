#Requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Backup', 'Restore')][string] $Operation,
    [Parameter(Mandatory)][string] $Store,
    [string] $Archive,
    [string] $Target
)

$ErrorActionPreference = 'Stop'
$storePath = (Resolve-Path -LiteralPath $Store).Path
$maxBytes = 128MB

function Invoke-Pg([string] $Program, [string[]] $Arguments, [hashtable] $Connection, [byte[]] $InputBytes) {
    $start = [System.Diagnostics.ProcessStartInfo]::new((Get-Command $Program -CommandType Application).Source)
    $start.UseShellExecute = $false
    $start.RedirectStandardInput = $true
    $start.StandardInputEncoding = [System.Text.UTF8Encoding]::new($false)
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    foreach ($key in @($start.Environment.Keys)) {
        if ($key -match '^PG') { [void]$start.Environment.Remove($key) }
    }
    foreach ($key in $Connection.Keys) { $start.Environment[$key] = $Connection[$key] }
    foreach ($argument in $Arguments) { $start.ArgumentList.Add($argument) }
    $process = [System.Diagnostics.Process]::Start($start)
    $output = [System.IO.MemoryStream]::new()
    try {
        $errors = $process.StandardError.ReadToEndAsync()
        if ($InputBytes) {
            $writing = $process.StandardInput.BaseStream.WriteAsync($InputBytes, 0, $InputBytes.Length)
        } else {
            $process.StandardInput.Close()
        }
        if ($writing) {
            # Drain stdout while psql reads the decrypted SQL from stdin.
            $draining = $process.StandardOutput.BaseStream.CopyToAsync([System.IO.Stream]::Null)
            $writeFailed = $false
            try {
                [void]$writing.GetAwaiter().GetResult()
                $process.StandardInput.Close()
            } catch {
                $writeFailed = $true
            }
            [void]$draining.GetAwaiter().GetResult()
        } else {
            $buffer = [byte[]]::new(65536)
            while (($count = $process.StandardOutput.BaseStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
                if ($output.Length + $count -gt $maxBytes) { throw 'PostgreSQL output exceeds the 128 MiB safety limit.' }
                $output.Write($buffer, 0, $count)
            }
        }
        $process.WaitForExit()
        $diagnostics = $errors.GetAwaiter().GetResult()
        if ($process.ExitCode -or $writeFailed) {
            $reason = switch -Regex ($diagnostics) {
                'extension .+ is not available' { 'destination is missing a PostgreSQL extension'; break }
                'unrecognized configuration parameter' { 'destination does not support an archive setting'; break }
                'permission denied|must be superuser' { 'insufficient database permissions'; break }
                'did not find magic string|does not appear to be a valid archive|unsupported version' { 'invalid or unsupported archive format'; break }
                'certificate verify failed' { 'TLS certificate verification failed'; break }
                'password authentication failed|no password supplied' { 'database authentication failed'; break }
                'could not connect|connection refused' { 'database connection failed'; break }
                'invalid byte sequence|syntax error at or near' { 'destination could not parse the SQL stream'; break }
                'invalid command \\' { 'destination psql does not recognize a dump command'; break }
                'already exists' { 'destination already contains a dump object'; break }
                'does not exist' { 'destination is missing a referenced database object'; break }
                'no password|database name' { 'invalid database connection arguments'; break }
                default { 'check database connectivity, permissions and compatibility' }
            }
            $location = if ($diagnostics -match '(?m)^psql:<stdin>:(\d+): ERROR:\s+([A-Z0-9]{5})\s*$') {
                " SQLSTATE $($Matches[2]) at line $($Matches[1])."
            }
            throw "$Program failed with exit code $($process.ExitCode) ($reason).$location"
        }
        return ,$output.ToArray()
    } finally {
        if (!$process.HasExited) { $process.Kill(); $process.WaitForExit() }
        $output.Dispose()
        $process.Dispose()
    }
}

function Read-Sql([hashtable] $Connection, [string] $Query) {
    $bytes = Invoke-Pg 'psql' @('-X', '-w', '-Atq', '-v', 'ON_ERROR_STOP=1', '-c', $Query) $Connection
    return [System.Text.Encoding]::UTF8.GetString($bytes).Trim()
}

if ($Operation -eq 'Backup') {
    $settings = Get-Content -LiteralPath (Join-Path $storePath 'source.json') -Raw | ConvertFrom-Json
    if ($settings.host -notmatch '^ep-[a-z0-9.-]+\.neon\.tech$' -or $settings.host -match '-pooler\.' -or
        $settings.database -ne 'neondb' -or $settings.user -ne 'devorbit_backup') {
        throw 'Expected the dedicated read-only Neon backup login and direct endpoint.'
    }
    $credential = Import-Clixml -LiteralPath (Join-Path $storePath 'credential.xml')
    if ($credential.UserName -ne $settings.user) { throw 'Backup credential does not match source.' }
    $connection = @{
        PGHOST = $settings.host; PGPORT = '5432'; PGDATABASE = $settings.database
        PGUSER = $settings.user; PGPASSWORD = $credential.GetNetworkCredential().Password
        PGSSLMODE = 'verify-full'; PGSSLROOTCERT = (Join-Path $storePath 'roots.pem')
        PGCONNECT_TIMEOUT = '20'; PGOPTIONS = '-c default_transaction_read_only=on'
    }
    if ((Read-Sql $connection 'SELECT current_database(), current_user') -ne 'neondb|devorbit_backup') {
        throw 'Unexpected backup database or role.'
    }
    $dump = Invoke-Pg 'pg_dump' @('-w', '--format=plain', '--encoding=UTF8', '--no-owner', '--no-acl') $connection
    $prefix = [System.Text.Encoding]::UTF8.GetString($dump, 0, [Math]::Min(256, $dump.Length))
    if ($prefix -notmatch 'PostgreSQL database dump') {
        throw 'Invalid PostgreSQL archive.'
    }
    Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
    $encrypted = [System.Security.Cryptography.ProtectedData]::Protect($dump, $null, 'CurrentUser')
    $name = [datetime]::UtcNow.ToString('yyyyMMddTHHmmssfffffffZ') + '.sql.dpapi'
    $temp = Join-Path $storePath ($name + '.partial')
    [System.IO.File]::WriteAllBytes($temp, $encrypted)
    [System.IO.File]::Move($temp, (Join-Path $storePath $name))
    $oldArchives = Get-ChildItem -LiteralPath $storePath -File |
        Where-Object { $_.Name -match '^\d{8}T\d{13}Z\.sql\.dpapi$' -and !$_.LinkType } |
        Sort-Object Name -Descending | Select-Object -Skip 7
    foreach ($old in $oldArchives) { Remove-Item -LiteralPath $old.FullName }
    Write-Output "Encrypted PostgreSQL backup saved: $name"
    return
}

if ($Target -notmatch '^devorbit_[a-f0-9]{16}_restore_test$' -or $env:PGHOST -ne '127.0.0.1' -or
    $env:PGPORT -notmatch '^\d{1,5}$' -or $env:PGDATABASE -ne $Target -or
    $Archive -notmatch '^\d{8}T\d{13}Z\.sql\.dpapi$') {
    throw 'Restore requires a named archive and a dedicated loopback restore test database.'
}
$connection = @{
    PGHOST = '127.0.0.1'; PGPORT = $env:PGPORT; PGDATABASE = $Target
    PGUSER = $env:PGUSER; PGPASSWORD = $env:PGPASSWORD ?? ''; PGCONNECT_TIMEOUT = '10'
}
if ((Read-Sql $connection 'SELECT current_database()') -ne $Target -or
    (Read-Sql $connection "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace") -ne '0') {
    throw 'Restore destination must be empty.'
}
$file = Get-Item -LiteralPath (Join-Path $storePath $Archive)
if ($file.LinkType -or $file.Length -gt ($maxBytes + 4096)) { throw 'Invalid backup archive.' }
Add-Type -AssemblyName System.Security.Cryptography.ProtectedData
$dump = [System.Security.Cryptography.ProtectedData]::Unprotect(
    [System.IO.File]::ReadAllBytes($file.FullName), $null, 'CurrentUser')
# Neon records physical column versions that stock PostgreSQL rejects.
# Remove only those generated ALTER statements before the first data section.
$restoreSql = [System.Text.UTF8Encoding]::new($false, $true).GetString($dump)
$firstCopy = [regex]::Match($restoreSql, '(?m)^COPY ')
if (!$firstCopy.Success) { throw 'Expected PostgreSQL COPY data sections.' }
$schemaSql = $restoreSql.Substring(0, $firstCopy.Index)
$option = '(?m)^ALTER TABLE ONLY public\.(?:"[A-Za-z_][A-Za-z0-9_]*"|[a-z_][a-z0-9_]*) ALTER COLUMN (?:"[A-Za-z_][A-Za-z0-9_]*"|[a-z_][a-z0-9_]*) SET \(pg_attver=[0-9]+\);\r?\n'
$schemaSql = [regex]::Replace($schemaSql, $option, '')
$dump = [System.Text.Encoding]::UTF8.GetBytes($schemaSql + $restoreSql.Substring($firstCopy.Index))
[void](Invoke-Pg 'psql' @('-X', '-w', '-q', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate', '--single-transaction', '--file', '-') $connection $dump)
Write-Output "Encrypted PostgreSQL backup restored to $Target"
