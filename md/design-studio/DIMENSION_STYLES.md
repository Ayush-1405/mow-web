# Mood Design Studio — Dimension Style Manager (DIMSTYLE, D)

**Date:** 2026-12-02. Second of the four "work like AutoCAD" batches the Owner asked for:
1. editing text in place;
2. the Dimension Style Manager (this one: part 1, the manager and five tabs; part 2, Alternate Units and Tolerances);
3. the Text Style and Layer dialogs;
4. the other double-click editors.

**Code:**
- `frontend/src/studio/core/dimstyles.js`: named styles, overrides, what a dimension takes from a style, Compare.
- `core/entities.js` (`dimGeometry`, `endMark`, `dimPartStyle`): how each setting is drawn.
- `core/dimformat.js`: the number formats; tolerances and alternate values (`composeDimText`).
- `render/textline.js`: draws a tolerance stacked (screen and PDF).
- `core/sysvars.js`: DIMTOL, DIMLIM, DIMTP, DIMTM, DIMTDEC, DIMTFAC, DIMALT, DIMALTF, DIMALTD typed.
- `screens/studio/dimstyle.jsx`: the dialogs, the live preview and the ribbon drop-down.
- `core/commands.js`: `-DIMSTYLE` and DIMUPT.
- `io/dxfExport.js` and `io/dxfImport.js`: the DIMSTYLE table, dimension styles and arrow blocks.

**Tests:**
- `tests/studio_dimstyles.test.mjs` (14 tests) and `tests/studio_dimtol.test.mjs` (10 tests, part 2).
- `dev/e2e_dimstylemgr.mjs` (Edge, 31 checks, real clicks and keys) and `dev/e2e_dimtol.mjs` (Edge, 24 checks, part 2).
- `dev/e2e_dimstyle.mjs` and `dev/e2e_office.mjs`, moved to the new dialogs.
- The command sweep (−DIMSTYLE).

## Named styles, as in AutoCAD

A drawing now has **named dimension styles**:
- There is always **Standard**. Older drawings get their one style as Standard, so nothing changes for them.
- **One style is current.** New dimensions are drawn in it and remember its name.
- **Modifying a style changes every dimension of that style.** A value changed on one dimension (in Properties) stays on that dimension, as AutoCAD's dimension overrides do.
- **Style overrides.** A setting changed with Override…, or by typing a variable such as DIMTXT, changes only the current settings. It shows as **&lt;style overrides&gt;** under the current style. Right-click it to **Save to current style**, or Delete it.
- **Importing.** A DWG or DXF from AutoCAD brings its styles in, each with the look of its own dimensions. The file's current style ($DIMSTYLE) is current. Each of the four samples comes in as its office style plus Standard.

## The Dimension Style Manager

Opened with `D`, `DIMSTYLE`, Format › Dimension style, or Annotate › Dimensions › Style.

| Part | What it does |
|---|---|
| Styles list | Every style; the current one marked ▸. Double-click makes a style current. Right-click: Set current, Rename, Delete (F2 renames, Delete key deletes). |
| List | All styles, or only the styles some dimension uses. |
| Preview | The selected style drawn by the Studio itself on a sample (horizontal, vertical, angular and radius dimensions), so the preview is exactly what the drawing will show. |
| Description | The style's name, or the overrides in words ("Suppress the first extension line = On"). |
| Set Current | Makes the selected style current (its overrides are dropped, as AutoCAD). |
| New… | Create New Dimension Style (name "Copy of …", Start With), then the tabs. |
| Modify… | The tabs for the selected style; on OK its dimensions follow. |
| Override… | The tabs for the current settings only. |
| Compare… | Two styles side by side by AutoCAD variable (DIMBLK1, DIMTXT, …), or all variables of one. Copy to clipboard. |
| Use office standard | (Studio) The office look for the current style, its layers and text styles. |

Rules, as AutoCAD:
- Standard cannot be renamed or deleted.
- The current style, and a style a dimension uses, cannot be deleted.
- Names up to 255 characters, without `< > / \ " : ; ? * | , = `` ` ``.

**Annotate › Dimensions** has the style drop-down: choosing a style makes it current.

**Properties › Dim style** gives the selected dimensions another style's look.

## The tabs

| Tab | Settings that work | Shown but not built yet |
|---|---|---|
| Lines | Dimension lines: colour, linetype, lineweight, extend beyond ticks, suppress line 1 / 2. Extension lines: colour, linetype of line 1 and of line 2, lineweight, suppress 1 / 2, extend beyond dimension lines, offset from origin, fixed length. | Baseline spacing (needs DIMBASELINE). |
| Symbols and Arrows | First and second arrowheads (AutoCAD's 20: closed filled, closed blank, closed, dot, architectural tick, oblique, open, origin indicator 1 and 2, right angle, open 30, dot small, dot blank, dot small blank, box blank / filled, datum triangle / filled, integral, none). Choosing the first sets the second too. Arrow size. Centre marks: none, mark or line, and size; drawn on radius and diameter dimensions whose line is outside the circle, as AutoCAD. | Leader arrowhead (new LEADERs keep their open arrow). Dimension break, arc length symbol, radius jog, linear jog (their commands are not built). |
| Text | Text style, text colour, fill (none, background, a colour), height, fraction height scale, frame. Vertical: centred (the line breaks around the text), above, outside, JIS, below. Horizontal: centred, at extension line 1 / 2, over extension line 1 / 2. View direction. Offset from the dimension line. Alignment: horizontal, aligned, ISO. | — |
| Fit | Best fit, arrows first, text first, both, always keep text between the extension lines; suppress arrows that do not fit. Text not in its place: beside the line, over it with a leader, over it without. Overall scale (DIMSCALE). Place text manually (the click that places the line also places the text). Draw the line between the extension lines. | Annotative; scale to layout. |
| Primary Units | Linear: scientific, decimal, engineering, architectural, fractional (or "as the drawing units"); the unit a decimal value is written in (Studio); precision; fraction format (horizontal, diagonal, not stacked); decimal separator; round off; prefix; suffix; scale factor; zero suppression (leading, trailing, 0 feet, 0 inches). Angular: decimal degrees, degrees-minutes-seconds, gradians, radians; precision; leading / trailing zeros. | Apply to layout dimensions only; sub-units. |
| Alternate Units | Display alternate units; unit format (scientific, decimal, engineering, architectural and fractional, stacked or not); precision; multiplier (DIMALTF); round distances to; prefix; suffix; zero suppression (leading, trailing, 0 feet, 0 inches); placement after or below the primary value. | Sub-units (the "cm" of a value under 1 m); Windows desktop format. |
| Tolerances | Method: None, Symmetrical, Deviation, Limits, Basic. Precision, upper value, lower value, scaling for height (DIMTFAC), vertical position (top, middle, bottom). Alignment: decimal separators or operational symbols. Zero suppression. The alternate value's tolerance: precision and zeros. | 0 feet / 0 inches of the alternate tolerance. |

**Ticks and fit.** Ticks (architectural, oblique) sit on the extension lines and never move outside, as in AutoCAD. Arrowheads and dots move out when they do not fit.

**The text grip.** Linear and aligned dimensions get AutoCAD's text grip: drag the text along the line, even past an extension line, and the line runs on to it.

## Tolerances and alternate units (part 2)

**How the text is written** (25 mm, 2 decimals, upper 0.1, lower 0.05, alternate inches × 1/25.4 at 3 decimals):

| Method | Drawn |
|---|---|
| Symmetrical | 25.00 ±0.10 (one line, at DIMTFAC × the height) |
| Deviation | 25.00 with +0.10 over -0.05 (stacked, at DIMTFAC × the height) |
| Limits | 25.10 over 24.95 (in place of the value) |
| Basic | 25.00 in a frame (the same setting as the Text tab's "Draw frame around text", AutoCAD's DIMGAP < 0) |
| Alternate units, after | 25.00 [0.984] |
| Alternate units, below | 25.00 over the dimension line, [0.984] under it |

Rules, as AutoCAD:
- A negative lower value is written with a plus; an exact zero is written `0` without a sign.
- The tolerance comes after the suffix (25.00 mm +0.10 / -0.05).
- The alternate value gets its own tolerance: the values × DIMALTF, at the alternate tolerance precision (DIMALTTD, 2 to start with).
- Angles get a tolerance in degrees. They get no alternate value; AutoCAD writes none on angles.
- **The vertical position** puts the stack against the value: its top level with the value's top, its middle at the middle, or its lower line on the value's baseline.
- **Alignment** lines the two values up on their decimal separators, or on their signs.
- **Text above the line moves up** by what a stack reaches below the value, so the stack never touches the line. With the alternate value below, the two lines are spaced so each clears the line by the gap, stacks included.
- **Switching a method to None, or unticking alternate units, keeps the values.** AutoCAD keeps DIMTP, DIMTM and DIMALTF while DIMTOL and DIMALT are 0, so switching back finds them again.
- **The dimension's own text:**
  - `<>` stands for the value with its tolerance; the alternate value is added after it (or below).
  - `[]` places the alternate value by hand.
  - Text without `<>` (for example "TYP") is written as it is, with no tolerance and no alternate value. *(Studio rule, to check against AutoCAD: see below.)*

**Where:**
- The style's tabs.
- **Properties:** Tolerance (None, Symmetrical, Deviation, Limits), its upper and lower values, and Alt units On / Off for the selected dimensions only, as AutoCAD's overrides. One Ctrl+Z each.
- **Typed variables:** DIMTOL, DIMLIM, DIMTP, DIMTM, DIMTDEC, DIMTFAC, DIMALT, DIMALTF, DIMALTD.
  - DIMTOL 1 writes ± when DIMTP = DIMTM, otherwise the two deviations. DIMLIM 1 turns DIMTOL off, and the other way round.
  - DIMTP and DIMTM are in the unit dimensions are written in, which is the drawing unit for a millimetre drawing.
  - A new millimetre drawing starts DIMALTF at 1/25.4 (inches beside millimetres). AutoCAD's imperial template has 25.4.

**Imported drawings:**
- **DXF with a DIMSTYLE table:** each style's DIMTOL, DIMLIM, DIMTP, DIMTM, DIMTDEC, DIMTOLJ, DIMTZIN, DIMALT, DIMALTF, DIMALTD, DIMALTU, DIMALTZ, DIMALTTD, DIMALTTZ, DIMALTRND, DIMAPOST and DIMTFAC are read. The dimensions get them, so their values stay live.
- **DWG** (the Studio does not read DWG dimension styles): a tolerance or alternate value AutoCAD drew stays as drawn, after the live value (`<>` then the stack). Limits, which have no value of their own, are kept as written.

## −DIMSTYLE (typed)

`-DIMSTYLE` takes the options **Save, Restore, STatus, Variables, Apply, ?**:
- **Save:** the current settings become a style, made current. An existing name asks "redefine it?".
- **Restore:** a style by name, or Enter and pick a dimension to use its style.
- **STatus / Variables:** list the variables of the current settings, or of a style.
- **Apply:** selected dimensions take the current style.
- **?:** lists the styles.

The variable `DIMSTYLE` reads the current style's name. It is read-only, as in AutoCAD.

## DXF

**Out:**
- Every style goes into the DIMSTYLE table with its variables: DIMPOST, DIMSCALE, DIMASZ, DIMEXO, DIMEXE, DIMRND, DIMDLE, DIMTXT, DIMCEN, DIMTSZ (ticks), DIMLFAC, DIMTFAC, DIMGAP (negative = frame), DIMTIH, DIMTOH, DIMSE1/2, DIMTAD, DIMZIN, DIMAZIN, DIMTOFL, DIMTIX, DIMSOXD, DIMCLRD/E/T, DIMADEC, DIMDEC, DIMAUNIT, DIMFRAC, DIMLUNIT, DIMDSEP, DIMTMOVE, DIMJUST, DIMSD1/2, DIMUPT, DIMATFIT, DIMTXSTY, DIMLWD, DIMLWE.
- Part 2 adds:
  - DIMTOL, DIMLIM, DIMTP, DIMTM, DIMTDEC, DIMTOLJ and DIMTZIN;
  - DIMALT, DIMALTF, DIMALTD, DIMALTU, DIMALTZ, DIMALTTD, DIMALTTZ, DIMALTRND and DIMAPOST (`prefix[]suffix`);
  - `\X` in DIMPOST for "alternate value below".

  DIMTALN (alignment) has no DXF group code, so it is not written.
- In a dimension's block a tolerance is AutoCAD's MTEXT stack `{\H0.7x;\S+0.10^-0.05;}`, at DIMTFAC. The alternate value below is the next line, with its exact line spacing (MTEXT 73 / 44).
- `$DIMSTYLE` names the current style, and each dimension names its own.
- Each dimension's block holds its parts with their own colour, linetype and lineweight.
- End marks are inserts of AutoCAD's arrow blocks (_DOT, _ARCHTICK, _OPEN, _BOXFILLED …). A closed filled arrow is a SOLID, as in AutoCAD.

**Not written:** DIMLTYPE, DIMLTEX1/2, DIMFXL, DIMTFILL and DIMTXTDIRECTION are kept in AutoCAD's extended data, which the Studio does not write yet; and the arrow block names (DIMBLK) in the style. A dimension's own block always shows it as drawn. AutoCAD uses those variables only if it redraws the dimension.

**In:**
- AutoCAD's arrow blocks come back as the same arrowhead kind.
- The style's prefix / suffix (DIMPOST) is read, so "2000.0 mm" stays a measured value with a suffix.

**Fixed in part 2 (a part 1 mistake):** DIMZIN for feet-and-inch styles was written with two cases swapped:
- "no 0' and no 0"" was written as 3; AutoCAD's 3 means "0" kept, 0' dropped";
- the reverse case was written as 0.

Decimal styles now write no feet part at all, as AutoCAD.

## To check with the Owner

- **Dot and tick sizes.** Sample 4's own arrow blocks, as AutoCAD saved them:
  - `_DOT` is a filled dot of diameter 1 × arrow size;
  - `_ARCHTICK` is a stroke 1 × arrow size long.

  The Studio has drawn dots at half that diameter, and has read ticks as √2 × longer, since before this batch. This batch keeps those sizes so no office drawing changes look. Measuring one printed or on-screen dimension against AutoCAD (an open item already) settles it. Both are then one-line changes.
- **"Dot small".** Sample 4 uses AutoCAD's "Dot small". It used to be read as a plain dot; it is now its own kind, drawn 5/8 the size of a dot, as AutoCAD's own blocks are in proportion. Its dimensions show smaller dots than before this batch.
- **Part 2, against AutoCAD itself:** these were written from AutoCAD's documented behaviour and have not been checked in AutoCAD:
  - "alternate value below" kept as `\X` in DIMPOST;
  - a zero deviation written as `0`;
  - text without `<>` getting no tolerance;
  - the alternate tolerance precision starting at 2.

  Opening an exported DXF in AutoCAD (an open item already) confirms them.
