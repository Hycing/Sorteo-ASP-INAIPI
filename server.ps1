# Mini servidor HTTP local para la app de Rifa Día de las Madres
# Sirve los archivos estáticos en http://localhost:8080/
# Requerido porque Chrome aísla el almacenamiento (IndexedDB) entre archivos file://
# lo que rompe la comunicación entre index.html y admin.html.

param(
  [int]$Port = 8080
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

$prefix = "http://localhost:$Port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)

try {
  $listener.Start()
} catch {
  Write-Host ""
  Write-Host "ERROR: No se pudo iniciar el servidor en el puerto $Port" -ForegroundColor Red
  Write-Host "Posibles causas:" -ForegroundColor Yellow
  Write-Host "  1. El puerto $Port ya esta en uso. Cierra otros servidores o cambia el puerto." -ForegroundColor Yellow
  Write-Host "  2. Falta permiso. Ejecuta como administrador, o usa otro puerto > 1024." -ForegroundColor Yellow
  Write-Host ""
  Write-Host "Detalle: $_" -ForegroundColor DarkRed
  Read-Host "Presiona ENTER para cerrar"
  exit 1
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Servidor RIFA DIA DE LAS MADRES iniciado" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  URL principal:  $prefix" -ForegroundColor White
Write-Host "  Panel admin:    ${prefix}admin.html" -ForegroundColor White
Write-Host "  Carpeta:        $root" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  CIERRA esta ventana para detener el servidor." -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# Abrir el navegador automáticamente
try { Start-Process $prefix } catch {}

$mimes = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.gif'  = 'image/gif'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
  '.csv'  = 'text/csv; charset=utf-8'
  '.txt'  = 'text/plain; charset=utf-8'
  '.md'   = 'text/markdown; charset=utf-8'
  '.woff' = 'font/woff'
  '.woff2'= 'font/woff2'
}

while ($listener.IsListening) {
  try {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response

    $rawPath = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
    $relPath = $rawPath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($relPath)) { $relPath = 'index.html' }

    # Evitar path traversal
    $relPath = $relPath -replace '\\', '/'
    $relPath = $relPath -replace '\.\.', ''

    $file = Join-Path $root $relPath

    if (Test-Path $file -PathType Leaf) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $mime = if ($mimes.ContainsKey($ext)) { $mimes[$ext] } else { 'application/octet-stream' }
      $res.ContentType = $mime
      $res.ContentLength64 = $bytes.Length
      $res.Headers.Add('Cache-Control', 'no-store')
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
      Write-Host "[200] $relPath" -ForegroundColor DarkGreen
    } else {
      $res.StatusCode = 404
      $msg = [Text.Encoding]::UTF8.GetBytes("404 Not Found: $relPath")
      $res.ContentType = 'text/plain; charset=utf-8'
      $res.ContentLength64 = $msg.Length
      $res.OutputStream.Write($msg, 0, $msg.Length)
      Write-Host "[404] $relPath" -ForegroundColor DarkYellow
    }

    $res.Close()
  } catch [System.Net.HttpListenerException] {
    # listener detenido
    break
  } catch {
    Write-Host "Error procesando peticion: $_" -ForegroundColor Red
    try { $res.Close() } catch {}
  }
}

$listener.Stop()
Write-Host "Servidor detenido." -ForegroundColor DarkGray
