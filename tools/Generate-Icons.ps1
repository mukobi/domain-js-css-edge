Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$iconDir = Join-Path $root "icons"
New-Item -ItemType Directory -Force -Path $iconDir | Out-Null

function New-RoundedRectanglePath {
  param(
    [float] $X,
    [float] $Y,
    [float] $Width,
    [float] $Height,
    [float] $Radius
  )

  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $diameter = $Radius * 2

  $path.AddArc($X, $Y, $diameter, $diameter, 180, 90)
  $path.AddArc($X + $Width - $diameter, $Y, $diameter, $diameter, 270, 90)
  $path.AddArc($X + $Width - $diameter, $Y + $Height - $diameter, $diameter, $diameter, 0, 90)
  $path.AddArc($X, $Y + $Height - $diameter, $diameter, $diameter, 90, 90)
  $path.CloseFigure()

  return $path
}

function Draw-CodeIcon {
  param(
    [int] $Size,
    [string] $Path
  )

  $bitmap = [System.Drawing.Bitmap]::new($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)

  try {
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $scale = $Size / 128.0
    $backgroundPath = New-RoundedRectanglePath -X (4 * $scale) -Y (4 * $scale) -Width (120 * $scale) -Height (120 * $scale) -Radius (26 * $scale)
    $background = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
      [System.Drawing.RectangleF]::new(0, 0, $Size, $Size),
      [System.Drawing.ColorTranslator]::FromHtml("#11181D"),
      [System.Drawing.ColorTranslator]::FromHtml("#182B27"),
      45
    )
    $graphics.FillPath($background, $backgroundPath)

    $border = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml("#2BA17B"), [Math]::Max(1.0, 4.5 * $scale))
    $border.Alignment = [System.Drawing.Drawing2D.PenAlignment]::Inset
    $graphics.DrawPath($border, $backgroundPath)

    $accent = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml("#44D49A"), [Math]::Max(2.0, 9.0 * $scale))
    $accent.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $accent.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $accent.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

    $gold = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml("#F2B94B"), [Math]::Max(1.5, 7.0 * $scale))
    $gold.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $gold.EndCap = [System.Drawing.Drawing2D.LineCap]::Round

    $leftPoints = [System.Drawing.PointF[]] @(
      [System.Drawing.PointF]::new(55 * $scale, 38 * $scale),
      [System.Drawing.PointF]::new(35 * $scale, 64 * $scale),
      [System.Drawing.PointF]::new(55 * $scale, 90 * $scale)
    )
    $rightPoints = [System.Drawing.PointF[]] @(
      [System.Drawing.PointF]::new(73 * $scale, 38 * $scale),
      [System.Drawing.PointF]::new(93 * $scale, 64 * $scale),
      [System.Drawing.PointF]::new(73 * $scale, 90 * $scale)
    )

    $graphics.DrawLines($accent, $leftPoints)
    $graphics.DrawLines($accent, $rightPoints)
    $graphics.DrawLine($gold, 68 * $scale, 35 * $scale, 60 * $scale, 93 * $scale)

    if ($Size -ge 32) {
      $dotBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml("#83E8BE"))
      foreach ($x in @(35, 48, 61)) {
        $graphics.FillEllipse($dotBrush, ($x * $scale), (22 * $scale), (6 * $scale), (6 * $scale))
      }
      $dotBrush.Dispose()
    }

    $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    if ($gold) { $gold.Dispose() }
    if ($accent) { $accent.Dispose() }
    if ($border) { $border.Dispose() }
    if ($background) { $background.Dispose() }
    if ($backgroundPath) { $backgroundPath.Dispose() }
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}

foreach ($size in @(16, 32, 48, 128)) {
  Draw-CodeIcon -Size $size -Path (Join-Path $iconDir "icon$size.png")
}
