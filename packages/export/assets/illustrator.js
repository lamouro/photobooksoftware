function buildBook(book) {
  var oldestVersion = 24
  var columns = 10
  var folder = new File($.fileName).parent
  var fonts = {}
  var replaced = []
  var problems = []
  var saved = []
  var built = 0

  function fileAt(path) {
    var parts = path.split('/')
    for (var i = 0; i < parts.length; i++) parts[i] = encodeURIComponent(parts[i])
    return new File(folder.absoluteURI + '/' + parts.join('/'))
  }

  function colorOf(ink) {
    var color
    if (ink.length === 4) {
      color = new CMYKColor()
      color.cyan = ink[0] * 100
      color.magenta = ink[1] * 100
      color.yellow = ink[2] * 100
      color.black = ink[3] * 100
      return color
    }
    color = new RGBColor()
    color.red = ink[0] * 255
    color.green = ink[ink.length === 3 ? 1 : 0] * 255
    color.blue = ink[ink.length === 3 ? 2 : 0] * 255
    return color
  }

  function fontCalled(name, label) {
    if (!fonts.hasOwnProperty(name)) {
      try {
        fonts[name] = app.textFonts.getByName(name)
      } catch (error) {
        fonts[name] = null
        replaced.push(label)
      }
    }
    return fonts[name]
  }

  function rangeOf(frame, start, end) {
    var range = frame.textRange
    range.end = end
    range.start = start
    return range
  }

  function addPath(holder, origin, outline) {
    var path = holder.pathItems.add()
    for (var i = 0; i < outline.points.length; i++) {
      var from = outline.points[i]
      var point = path.pathPoints.add()
      point.anchor = [origin[0] + from[0], origin[1] - from[1]]
      point.leftDirection = [origin[0] + from[2], origin[1] - from[3]]
      point.rightDirection = [origin[0] + from[4], origin[1] - from[5]]
      point.pointType = PointType.CORNER
    }
    path.closed = outline.closed
    path.filled = false
    path.stroked = false
    return path
  }

  function clip(group, origin, outline) {
    addPath(group, origin, outline).clipping = true
    group.clipped = true
  }

  function addShape(layer, origin, item) {
    var holder = item.outlines.length > 1 ? layer.groupItems.add() : layer
    for (var i = 0; i < item.outlines.length; i++) {
      var path = addPath(holder, origin, item.outlines[i])
      if (item.fill) {
        path.filled = true
        path.fillColor = colorOf(item.fill)
      }
      if (item.stroke) {
        path.stroked = true
        path.strokeColor = colorOf(item.stroke)
        path.strokeWidth = item.strokeWidth
      }
    }
  }

  function place(holder, origin, item) {
    var placed = holder.placedItems.add()
    placed.file = fileAt(item.link)
    placed.width = item.width
    placed.height = item.height
    placed.position = [
      origin[0] + item.center[0] - item.width / 2,
      origin[1] - item.center[1] + item.height / 2
    ]
    if (item.angle) placed.rotate(-item.angle)
    placed.opacity = item.opacity * 100
    placed.name = item.name
    return placed
  }

  function addPhoto(layer, origin, item) {
    var group = layer.groupItems.add()
    group.name = item.name
    var placed = place(group, origin, item)
    clip(group, origin, item.mask)
    if (book.embed) placed.embed()
  }

  function addShadow(layer, origin, item) {
    var placed = place(layer, origin, item)
    if (book.embed) placed.embed()
  }

  function withoutSpaces(text) {
    return text.replace(/[\s\u0003\u00a0\u00ad\u200b]/g, '')
  }

  function hasSameLines(frame, lines) {
    if (frame.lines.length !== lines.length) return false
    for (var i = 0; i < lines.length; i++) {
      if (withoutSpaces(frame.lines[i].contents) !== withoutSpaces(lines[i])) return false
    }
    return true
  }

  function addText(layer, origin, item) {
    var left = origin[0] + item.center[0] - item.width / 2
    var top = origin[1] - item.center[1] + item.height / 2
    var area = layer.pathItems.rectangle(top, left, item.width, item.height)
    var frame = layer.textFrames.areaText(area)
    if (item.columns > 1) {
      frame.columnCount = item.columns
      frame.columnGutter = item.columnGap
    }
    frame.contents = item.contents
    var i
    for (i = 0; i < item.spans.length; i++) {
      var span = item.spans[i]
      var look = rangeOf(frame, span.start, span.end).characterAttributes
      var font = fontCalled(span.font, span.fontLabel)
      if (font) look.textFont = font
      look.size = span.size
      look.autoLeading = false
      look.leading = span.leading
      look.tracking = span.tracking
      look.baselineShift = span.shift
      look.underline = span.underline
      look.fillColor = colorOf(span.color)
    }
    for (i = 0; i < item.paragraphs.length; i++) {
      var paragraph = item.paragraphs[i]
      var layout = rangeOf(frame, paragraph.start, paragraph.end).paragraphAttributes
      layout.justification = {
        left: Justification.LEFT,
        center: Justification.CENTER,
        right: Justification.RIGHT,
        justify: Justification.FULLJUSTIFYLASTLINELEFT
      }[paragraph.align]
      layout.hyphenation = false
      layout.spaceBefore = paragraph.spaceBefore
      layout.spaceAfter = paragraph.spaceAfter
      layout.leftIndent = paragraph.indent
      layout.firstLineIndent = paragraph.firstLineIndent
      if (paragraph.indent) {
        var tab = new TabStopInfo()
        tab.alignment = TabStopAlignment.Left
        tab.position = paragraph.indent
        layout.tabStops = [tab]
      }
    }
    if (item.angle) frame.rotate(-item.angle)
    if (!hasSameLines(frame, item.lines)) {
      frame.name = 'Check line breaks'
      throw new Error(
        'the lines of "' + item.lines[0] + '" break differently. Compare with the PDF.'
      )
    }
  }

  function addGuide(layer, origin, page) {
    var margin = page.safeMargin
    var width = page.width - 2 * margin
    var height = page.height - 2 * margin
    if (!margin || width <= 0 || height <= 0) return
    var guide = layer.pathItems.rectangle(origin[1] - margin, origin[0] + margin, width, height)
    guide.guides = true
  }

  function newDocument(file) {
    var first = file.pages[0]
    var preset = new DocumentPreset()
    preset.title = file.name
    preset.colorMode = book.isCmyk ? DocumentColorSpace.CMYK : DocumentColorSpace.RGB
    preset.units = RulerUnits.Points
    preset.width = first.width
    preset.height = first.height
    preset.documentBleedLink = true
    preset.documentBleedOffsetRect = [file.bleed, file.bleed, file.bleed, file.bleed]
    var names = app.startupPresetsList
    var chosen = names[0]
    for (var i = 0; i < names.length; i++) if (names[i] === 'Print') chosen = names[i]
    return app.documents.addDocument(chosen, preset, false)
  }

  function save(document, name) {
    var file = fileAt(name + '.ai')
    for (var count = 2; file.exists; count++) file = fileAt(name + ' (' + count + ').ai')
    document.saveAs(file, new IllustratorSaveOptions())
    saved.push(decodeURIComponent(file.name))
  }

  function buildFile(file) {
    var document = newDocument(file)
    var layers = { Guides: document.layers[0] }
    layers.Guides.name = 'Guides'
    var names = ['Background', 'Photos', 'Text']
    for (var n = 0; n < names.length; n++) {
      layers[names[n]] = document.layers.add()
      layers[names[n]].name = names[n]
    }
    var builders = { shape: addShape, photo: addPhoto, shadow: addShadow, text: addText }
    var first = file.pages[0]
    var stepX = first.width + 2 * file.bleed + 36
    var stepY = first.height + 2 * file.bleed + 36
    var across = Math.min(columns, file.pages.length)
    var down = Math.ceil(file.pages.length / columns)
    var startX = first.width / 2 - ((across - 1) * stepX + first.width) / 2
    var startY = -first.height / 2 + ((down - 1) * stepY + first.height) / 2
    for (var i = 0; i < file.pages.length; i++) {
      var page = file.pages[i]
      var origin = [startX + (i % columns) * stepX, startY - Math.floor(i / columns) * stepY]
      var frame = [origin[0], origin[1], origin[0] + page.width, origin[1] - page.height]
      var artboard = document.artboards[0]
      if (i) artboard = document.artboards.add(frame)
      else artboard.artboardRect = frame
      artboard.name = page.name
      addGuide(layers.Guides, origin, page)
      for (var j = 0; j < page.items.length; j++) {
        var item = page.items[j]
        var holder = layers[item.layer]
        if (item.cut) holder = holder.groupItems.add()
        try {
          try {
            builders[item.kind](holder, origin, item)
          } finally {
            if (item.cut) clip(holder, origin, item.cut)
          }
        } catch (error) {
          problems.push(page.name + ': ' + error.message)
        }
      }
      built++
    }
    layers.Guides.printable = false
    layers.Guides.locked = true
    save(document, file.name)
  }

  function report() {
    var lines = ['Pages built: ' + built, 'Saved: ' + (saved.join(', ') || 'nothing')]
    if (replaced.length) lines.push('', 'Fonts replaced:', replaced.join('\n'))
    if (problems.length) {
      lines.push('', 'To check: ' + problems.length, problems.slice(0, 20).join('\n'))
    }
    alert(lines.join('\n'))
  }

  if (parseInt(app.version, 10) < oldestVersion) {
    alert('This script needs Illustrator 2020 or newer. Open the PDF beside it instead.')
    return
  }
  var alerts = app.userInteractionLevel
  app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS
  app.coordinateSystem = CoordinateSystem.DOCUMENTCOORDINATESYSTEM
  try {
    for (var i = 0; i < book.files.length; i++) {
      try {
        buildFile(book.files[i])
      } catch (error) {
        problems.push(book.files[i].name + ': ' + error.message)
      }
    }
  } finally {
    app.userInteractionLevel = alerts
  }
  report()
}
