param(
    [string]$PayloadPath = (Join-Path $PSScriptRoot '..\test-lead.local.json'),
    [string]$BaseUrl = 'http://127.0.0.1:3000'
)

$envFile = Join-Path $PSScriptRoot '..\.env'
if (-not (Test-Path $envFile)) {
    throw "Arquivo .env não encontrado em $envFile. Copie .env.example para .env e defina API_TOKEN."
}

$tokenLine = Get-Content $envFile | Where-Object { $_ -match '^API_TOKEN=' } | Select-Object -First 1
if (-not $tokenLine) {
    throw 'API_TOKEN não definido no .env'
}
$apiToken = $tokenLine -replace '^API_TOKEN=', ''

if (-not (Test-Path $PayloadPath)) {
    throw "Payload não encontrado em $PayloadPath"
}

$payloadJson = Get-Content $PayloadPath -Raw
$payload = $payloadJson | ConvertFrom-Json

if ($payload.dryRun -ne $true) {
    throw 'Bloqueado: o payload precisa ter "dryRun": true na raiz para rodar por este script (protege contra gravação real acidental no Syonet).'
}

curl.exe --request POST "$BaseUrl/leads" `
    --header "Authorization: Bearer $apiToken" `
    --header 'Content-Type: application/json' `
    --data $payloadJson
