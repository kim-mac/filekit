# Requires Microsoft Word. The text and shapes are original FileKit fixtures.
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$document = $word.Documents.Add()
try {
    $document.PageSetup.PageWidth = 432
    $document.PageSetup.PageHeight = 480
    $document.PageSetup.LeftMargin = 32
    $document.PageSetup.TopMargin = 28
    $document.Content.Font.Name = 'Arial'
    $anchor = $document.Paragraphs.Item(1).Range

    function Position-Shape($shape, $x, $y) {
        $shape.RelativeHorizontalPosition = 1 # Page
        $shape.RelativeVerticalPosition = 1   # Page
        $shape.Left = $x
        $shape.Top = $y
        $shape.WrapFormat.Type = 3
    }
    function Add-Label($value, $x, $y, $size) {
        $label = $document.Shapes.AddTextbox(1, $x, $y, 175, 26, $anchor)
        Position-Shape $label $x $y
        $label.Line.Visible = 0
        $label.Fill.Visible = 0
        $label.TextFrame.MarginLeft = 0
        $label.TextFrame.MarginTop = 0
        $label.TextFrame.TextRange.Text = $value
        $label.TextFrame.TextRange.Font.Name = 'Arial'
        $label.TextFrame.TextRange.Font.Size = $size
    }
    function Add-Outline($kind, $x, $y, $width, $height) {
        $shape = $document.Shapes.AddShape($kind, $x, $y, $width, $height, $anchor)
        Position-Shape $shape $x $y
        $shape.Fill.Visible = 0
        $shape.Line.ForeColor.RGB = 0
        $shape.Line.Weight = 0.75
    }

    Add-Label 'Community Garden' 32 28 20
    Add-Label 'Plot request' 32 61 12
    Add-Label 'Applicant' 32 96 11
    Add-Label 'Plot name' 32 139 11
    Add-Label 'Volunteer' 49 186 11
    Add-Label 'Weekends' 49 221 11
    Add-Label 'Signature' 32 276 11
    Add-Outline 1 104 92 230 24
    Add-Outline 1 104 135 170 22
    Add-Outline 1 32 187 12 12
    Add-Outline 9 32 222 12 12
    $line = $document.Shapes.AddLine(104, 288, 318, 288, $anchor)
    Position-Shape $line 104 288
    $line.Line.ForeColor.RGB = 0
    $line.Line.Weight = 0.75
    $document.ExportAsFixedFormat((Join-Path $PSScriptRoot 'flat-word.pdf'), 17, $false, 0, 0, 1, 1, 0, $false)
} finally {
    $document.Close(0)
    $word.Quit(0)
}
