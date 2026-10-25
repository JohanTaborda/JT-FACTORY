<#
.SYNOPSIS
  Trae a este PC el último respaldo nocturno de la base de la fábrica, por Tailscale.

.DESCRIPTION
  Sección "Respaldos y monitoreo": una vez por semana, una copia fuera de Contabo. Busca el
  respaldo más reciente en /var/backups/fabrica del servidor, lo copia con scp por la tailnet y
  comprueba que la copia sea idéntica (SHA-256). Usa el ssh y el scp que trae Windows.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\servidor\traer-respaldo.ps1

.EXAMPLE
  .\scripts\servidor\traer-respaldo.ps1 -Destino D:\Respaldos\JT-Factory
#>
param(
  # Nombre del servidor en la tailnet (MagicDNS).
  [string]$Servidor = 'jt-factory',
  [string]$Usuario = 'johan',
  # Tu llave SSH privada (no se lee ni se copia: solo se le pasa a ssh).
  [string]$Llave = (Join-Path $HOME '.ssh\jt_factory_oracle'),
  [string]$Destino = (Join-Path $HOME 'Documents\JT-Factory\respaldos')
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $Llave)) { throw "No encuentro la llave SSH en $Llave (usa -Llave)." }
if (-not (Get-Command scp -ErrorAction SilentlyContinue)) { throw 'Falta el cliente OpenSSH de Windows (ssh y scp).' }

$remoto = "$Usuario@$Servidor"
$opciones = @('-i', $Llave, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15')

Write-Host "Buscando el último respaldo en $Servidor..."
$ultimo = & ssh @opciones $remoto 'ls -1 /var/backups/fabrica/fabrica-*.db 2>/dev/null | sort | tail -n 1'
if ($LASTEXITCODE -ne 0) { throw "No pude conectarme a $remoto por Tailscale (¿está Tailscale encendido en este PC?)." }
$ultimo = "$ultimo".Trim()
if (-not $ultimo) { throw 'El servidor todavía no tiene respaldos nocturnos (se crean a las 3:00).' }

$nombre = Split-Path $ultimo -Leaf
New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$local = Join-Path $Destino $nombre

Write-Host "Copiando $nombre..."
& scp @opciones "${remoto}:$ultimo" $local
if ($LASTEXITCODE -ne 0) { throw 'scp no pudo copiar el respaldo.' }

$sumaRemota = (& ssh @opciones $remoto "sha256sum '$ultimo'") -split '\s+' | Select-Object -First 1
$sumaLocal = (Get-FileHash -Algorithm SHA256 $local).Hash.ToLower()
if ($sumaRemota -ne $sumaLocal) {
  Remove-Item $local -Force
  throw 'La copia no coincide con el respaldo del servidor (SHA-256); se borró. Vuelve a intentarlo.'
}

$tamano = [math]::Round((Get-Item $local).Length / 1MB, 2)
Write-Host "Listo: $local ($tamano MB, SHA-256 verificado)."
