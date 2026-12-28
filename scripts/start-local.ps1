param([switch]$SkipBuild)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$dev=Join-Path $env:LOCALAPPDATA 'CodyArc\development'
$data=Join-Path $dev 'data'
$bin=Join-Path $dev 'node_modules\@embedded-postgres\windows-x64\native\bin'
$pw=Join-Path $dev 'pwd.txt'
function Invoke-LocalNpm {
  & npm.cmd @args
  if($LASTEXITCODE){throw "Failed npm $args"}
}
if(!(Test-Path -LiteralPath $dev)){ New-Item -ItemType Directory -Path $dev | Out-Null }
if(!(Test-Path "$bin\pg_ctl.exe")){
  Invoke-LocalNpm install --prefix $dev --ignore-scripts --save-exact @embedded-postgres/windows-x64@17.12.0-beta.19
}
if(!(Test-Path -LiteralPath $data)){
  if(Test-Path $pw){throw 'Check the previous development database setup.'}
  [IO.File]::WriteAllText($pw,[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)))
  & "$bin\initdb.exe" -D $data -U postgres --pwfile=$pw -A scram-sha-256 --encoding=UTF8 --locale=C
  if($LASTEXITCODE){throw 'Database initialization failed.'}
}
if(!(Test-Path "$data\postmaster.pid")){
  & "$bin\pg_ctl.exe" start -D $data -o '-p 55479 -h 127.0.0.1' -l "$dev\server.log" -w
  if($LASTEXITCODE){throw 'Database startup failed.'}
}
$env:NODE_ENV='development'
$env:DATABASE_URL="postgresql://postgres:$([IO.File]::ReadAllText($pw).Trim())@127.0.0.1:55479/codyarc_local"
$env:WEB_ORIGIN='http://127.0.0.1:4100'
$env:API_PORT='4100'
$env:SMTP_HOST='127.0.0.1'
$env:SMTP_PORT='11025'
$env:SMTP_USER=$null
$env:SMTP_PASSWORD=$null
$env:EMAIL_FROM='dev@codyarc.test'
$env:VITE_EMAIL_REGISTRATION='1'
$env:VITE_LOCAL_INBOX='1'
if(!(Test-Path node_modules/.bin/vite.cmd)){Invoke-LocalNpm ci}
if(!(Test-Path apps/api/node_modules/.bin/prisma.cmd)){Invoke-LocalNpm ci --prefix apps/api}
Push-Location apps/api
try {
  node --input-type=module -e 'import pg from "pg";const db=new pg.Client({connectionString:process.env.DATABASE_URL.replace("/codyarc_local","/postgres")});await db.connect();try{await db.query("CREATE DATABASE codyarc_local")}catch(e){if(e.code!=="42P04")throw e}finally{await db.end()}'
  if($LASTEXITCODE){throw 'Local database unavailable.'}
} finally {Pop-Location}
Invoke-LocalNpm run db:deploy --prefix apps/api
if(!$SkipBuild){
  Invoke-LocalNpm run build --prefix apps/api
  Invoke-LocalNpm run build
}
Write-Output 'Local website http://127.0.0.1:4100 and verification inbox http://127.0.0.1:18025'
node apps/api/local.mjs
if($LASTEXITCODE){throw 'Website stopped unexpectedly.'}
