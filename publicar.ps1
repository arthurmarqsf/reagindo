# Publica o Reagindo no GitHub Pages SÓ se os testes automáticos passarem.
# Uso:  .\publicar.ps1 "o que mudou"
# Antes de publicar: sobe a versão (?v=N no index.html/extras.js e o cache do sw.js) e roda os testes.
param([Parameter(Mandatory = $true)][string]$Mensagem)
$ErrorActionPreference = 'Continue'  # git/npx escrevem avisos no stderr; o resultado é conferido pelo código de saída
Set-Location $PSScriptRoot

# 1) nova versão (senão o celular continua com o arquivo velho guardado)
$idx = Get-Content index.html -Raw -Encoding UTF8
$m = [regex]::Match($idx, '\?v=(\d+)')
$v = [int]$m.Groups[1].Value + 1
$utf8 = New-Object System.Text.UTF8Encoding($false)
$orig = @{}; foreach ($f in 'index.html', 'extras.js', 'sw.js', 'seguro.js') { $orig[$f] = [IO.File]::ReadAllText("$PSScriptRoot\$f", $utf8) }
foreach ($f in 'index.html', 'extras.js') {
  $t = [IO.File]::ReadAllText("$PSScriptRoot\$f", $utf8) -replace '\?v=\d+', "?v=$v"
  [IO.File]::WriteAllText("$PSScriptRoot\$f", $t, $utf8)
}
$sw = [IO.File]::ReadAllText("$PSScriptRoot\sw.js", $utf8) -replace "reagindo-v\d+", "reagindo-v$v"
[IO.File]::WriteAllText("$PSScriptRoot\sw.js", $sw, $utf8)
$sg = [IO.File]::ReadAllText("$PSScriptRoot\seguro.js", $utf8) -replace "VERSAO = 'v\d+'", "VERSAO = 'v$v'"
[IO.File]::WriteAllText("$PSScriptRoot\seguro.js", $sg, $utf8)
Write-Host "Versao v$v" -ForegroundColor Cyan

# 2) testes
Push-Location testes
if (-not (Test-Path node_modules)) { npm install --no-audit --no-fund | Out-Null }
$env:PLAYWRIGHT_BROWSERS_PATH = 'D:\Tools\ms-playwright'
npx playwright test
$ok = $LASTEXITCODE -eq 0
Pop-Location
if (-not $ok) { Write-Host "TESTES FALHARAM - nada foi publicado. Corrija e rode de novo." -ForegroundColor Red; foreach ($f in $orig.Keys) { [IO.File]::WriteAllText("$PSScriptRoot\$f", $orig[$f], $utf8) }; exit 1 }

# 3) publica (pega antes o que outras sessões já enviaram)
git add -A
git commit -m "$Mensagem (v$v)"
git pull --rebase
git push
Write-Host "Publicado v$v em https://arthurmarqsf.github.io/reagindo/" -ForegroundColor Green
