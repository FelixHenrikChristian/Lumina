# Long-lived thumbnail worker. Each stdin line is a base64 JSON request
# { id, source, output, width, height, quality }; each response line is
#   LUMINA_THUMB:<base64 JSON { id, ok, width, height } | { id, ok:false, error }>
# Thumbnails come from IShellItemImageFactory (see WindowsThumbnail.cs), so
# the worker must stay single-threaded apartment (-Sta) for COM.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

Add-Type -Path (Join-Path $PSScriptRoot 'WindowsThumbnail.cs') -ReferencedAssemblies System.Drawing

[Console]::Out.WriteLine('LUMINA_THUMB_READY')
[Console]::Out.Flush()

while (($line = [Console]::In.ReadLine()) -ne $null) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $id = $null
  try {
    $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))
    $request = ConvertFrom-Json -InputObject $json
    $id = $request.id
    $size = [Lumina.WindowsShell.ThumbnailRunner]::Generate(
      [string]$request.source,
      [string]$request.output,
      [int]$request.width,
      [int]$request.height,
      [long]$request.quality
    )
    $response = @{ id = $id; ok = $true; width = $size[0]; height = $size[1] }
  } catch {
    $response = @{ id = $id; ok = $false; error = $_.Exception.Message }
  }

  $responseJson = ConvertTo-Json -InputObject $response -Compress -Depth 3
  $responseBase64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($responseJson))
  [Console]::Out.WriteLine("LUMINA_THUMB:$responseBase64")
  [Console]::Out.Flush()
}
