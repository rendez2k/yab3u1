## 2.7.35 — Undo for region edits, spot preview, quicker Apply

- **Undo covers joins, divisions and spots.** In Split → By shape, Undo now steps back through joined regions, divided regions and cut spots as well as selections and colours.
- **See the spot before you cut.** With "Cuts a round spot out of it" chosen, a ring follows the pointer over the model at the chosen width.
- **A spot lands where you click.** The spot is centred on the exact point clicked, not the middle of the nearest preview triangle.
- **Suggested spot width.** The width starts at about a twentieth of the model's size instead of a fixed 4 mm; a width you type is kept.
- **Quicker Apply.** Applying a shape edit uses the regions already found instead of searching the model for them again.

## 2.7.34 — Faster dividing, round spots, cleaner photo colours

- **Dividing a region is quick.** The first detection is kept in memory while the same model is open, so dividing a region or choosing a different detail no longer reads and searches the whole model again.
- **Cut a round spot out of a region.** In Split → By shape, set "Clicking a region" to "Cuts a round spot out of it", set the spot width and click the middle of an eye, button or similar feature. That part becomes a region of its own, even where there is no crease to divide along.
- **Photo colours without the backdrop.** Colours picked from a reference photo now leave out the colour that fills the edge of the picture.

## 2.7.33 — Join and divide regions by hand

- **Join regions.** In Split → By shape, set "Clicking a region" to "Marks it to join with others", click the regions that belong together and press Join marked regions. They become one region with one number, for colouring and for the colour kit.
- **Divide a region.** Set it to "Divides it into smaller regions" and click a region: it is divided along its creases and the pieces keep its colour. A region with no crease cannot be divided this way and says so. Clicking a joined region takes it apart again.
- **Paint check after colouring by number.** After Apply colours the message adds how many colours are on the model and whether there are stray specks, without a trip to the Check step.
- **Colour names in the AI request.** The colour kit request now lists each allowed colour with a name, such as "#D92D25 (Red)", using the name saved with a Full Spectrum reel where there is one. The answer is still read by hex code.

## 2.7.32 — Other slicers in Easy mode

- **"Also write a project for" now shows in Easy mode** in the Workbench, under Format, so you can tick extra slicers without switching to Advanced.
- The slicer tick boxes now sit in even columns instead of a ragged row.

## 2.7.31 — Finer regions

- **Raised detail, then the body in pieces.** Split → By shape has a third "Look for" choice. It finds raised detail as before, then divides the body that is left along its creases, so a head, eyes, belly plates and legs can become regions of their own for colouring by number and for the colour kit.
- **Kit pictures cope with many regions.** With more than 24 regions the kit picture is drawn larger with smaller number labels, and its views are now called Side 1 to Side 4, Top and Underneath, since a model can sit on the plate facing any way.
- The body pieces follow the shape only. Expect some arbitrary divisions on smooth areas and some features that stay joined; give neighbouring pieces the same colour where that happens.

## 2.7.30 — Colour kit: ask an AI for the colours

- **Download a colour kit.** After detecting regions in the Workbench (Split → By shape), open "Ask an AI for the colours". Download kit gives you a zip with `regions.png` (the model from six sides, every region numbered and tinted so they can be told apart), `request.txt` (a ready-written request that lists the regions and asks for one `number: colour` line each) and your photos. Copy the request puts the same words on the clipboard.
- **Attach reference photos.** Add up to two photos of the model already printed or painted the way you want. They go in the kit, and the request tells the assistant to match them.
- **Say which colours are allowed.** Type hex codes, load your saved Full Spectrum reels, or pick the main colours out of the photos. The request then asks for those colours only.
- **Paste the answer back.** Paste the assistant's reply and the regions are filled in under Colour by number, moved to the nearest allowed colour if you gave a list. Check the model, then Apply colours.
- Nothing is sent anywhere by YAB3D: you carry the kit to the assistant yourself. Colours picked from photos include the background, so check that list before using it.

## 2.7.29 — Numbered regions and colour by number

- **Find raised detail.** In the Workbench, Split → By shape has a new "Look for" choice: Raised detail. It picks out what stands proud of the body (flames on an egg, horns, wings, lettering), one region each, by wearing away everything slim and seeing what was lost. The existing crease-based finder is still the default.
- **Regions are numbered on the model.** After detection every region shows its number where you can see it, matching the list, and the numbers follow as you turn the view.
- **Colour by number.** A new action gives each region its own filament: pick a colour, click the regions that should use it, repeat, then apply once. Regions left without a colour keep their paint, and Undo restores the original.
- Raised detail suits sculpted models. On models with sharp corners the corners themselves can be picked up as a region; leave those uncoloured. Up to 63 raised regions are kept, largest first, and the 750,000-triangle limit of shape detection applies.

## 2.7.28 — Open plain STL files

- **STL files now open.** Drop or pick an `.stl` in the converter, the Workbench or Full Spectrum and it opens as a one-colour project, ready to paint, split, arrange and download for your slicer. Binary and text STL both work.
- An STL has no units, colours or plate. It is read as millimetres, placed flat on the plate where its lowest point sits, and given one grey filament. Repeated corners are joined into a single mesh and triangles with no area are dropped; nothing else about the shape changes.
- Batch conversion still takes 3MF files only. Files above three million triangles are refused with a message.

## 2.7.27 — Paint check

- **Check the paint before you print.** A new Paint check, beside the download in the converter and in the Workbench's Advanced view, looks over a painted model and lists each filament: how much of the surface it covers, in how many patches, and between which heights it is used.
- **Stray specks are counted and can be removed.** Patches narrower than a width you choose (0.5 mm to start) that sit wholly inside another colour are reported, with the heights they are at. Tick one box and the download repaints them to match their surroundings; the result says how many were changed.
- It reads the project the download would write, so merges and slot changes are included. Faces with fine brush detail are not judged, and PrusaSlicer downloads can be checked but not cleaned. The check is made on the model's surface and has not been compared with a slice.

## 2.7.26 — Turn to fit, and more slicers in one download

- **Turn 90° to fit.** When a single object is too long for the plate one way but fits the other, the Workbench offers one button that turns it a quarter turn. Undo puts it back.
- **Fixed: a turned object was still measured with its old outline.** After Spin Z, the size shown and the fit check counted the original that is kept only for Undo, so a model that fitted once turned could still be refused.
- **More names in "Also write a project for".** Creality Print, Orca-Flashforge, QIDI Studio, ElegooSlicer and Anycubic Slicer Next can be ticked. Each gets a copy of the OrcaSlicer project under its own name, since these slicers are built on OrcaSlicer. These copies have not been opened in those slicers yet.

## 2.7.25 — Filament swaps become tool changes on the U1

- **No more waiting at the printer.** When a single-colour print has filament swaps at set layers (PrusaSlicer's M600, or Orca's colour change) and the U1 has free tools, each new colour is given its own slot and the swap is written as a tool change. A swap back to an earlier colour returns to that colour's slot.
- If there are more colours than free tools, or the plate already prints in several colours, the swaps stay as pauses, exactly as before.
- **The download now says what happened to layer changes.** After an export the page lists the swaps turned into tool changes and which colour to load in which slot, plus any colour changes, pauses and height ranges carried over, and anything left out.

## 2.7.24 — Easy and Advanced

- **A switch at the top of the Workbench: Easy or Advanced.** It replaces the Simple view item that was tucked away in the App menu.
- **Easy** shows only your slicer and the download. Blends, reel changes, painting, splitting, layout and print settings are out of the way. If the model has more colours than your printer has inputs, one button, *Fit the colours to my printer*, merges the closest colours until it fits and tells you which ones it merged.
- **Advanced** is the full Workbench, with everything configurable, including Full Spectrum blends and the new option to write a project for several slicers at once.
- A first visit now starts in Easy. If you had already chosen a view, it is kept.

## 2.7.23 — One click, a project for every slicer

- **Also write a project for.** Under the format menu you can now tick any of the other slicers. The download becomes one zip holding a project for each: Snapmaker Orca, Bambu Studio, OrcaSlicer and PrusaSlicer, each written exactly as it would be on its own.
- If one slicer cannot take the project (too many colours for it, say, or no Bambu printer chosen yet), the others are still written and the result lists which was skipped and why. The zip carries the same list as a text file.
- The page stays on the format you were looking at, with your layout and slot choices untouched.

## 2.7.22 — Colour changes and height ranges survive conversion

- A colour change, pause or tool change set at a layer in the source project is now written into the converted project for Snapmaker Orca, Orca, Bambu Studio and PrusaSlicer, with its filament number following the colour mapping. Before, these were dropped and had to be recreated by hand.
- Height-range modifiers (settings that apply between two heights of one object) are carried too. The range's filament and layer height always travel; other settings travel between slicers of the same family and are listed as left out when the destination names them differently.
- Custom G-code typed for the source printer is still left out, and the export says how many entries that was.
- A filament used only by a layer change or a height range is no longer treated as unused.
- File layouts were taken from the Bambu Studio and PrusaSlicer sources. They have not yet been opened in a real slicer from here, so check the layer slider after the first conversion.

## 2.7.21 — Fewer, bigger parts from an automatic split

- **Smallest part to separate.** Automatic · painted regions now has a size limit, set to 100 mm² (about a 10 mm square) to begin with. Colours smaller than that stay painted on the body instead of becoming tiny parts to print and glue. On the nine-colour test figure this takes the split from 22 objects to 12. Choose "Any size" to get every piece as before.
- **Inlays lie flat.** An inlay part is now placed with its shown surface upwards rather than standing on its edge.
- The notes after a split say how many small colours were left painted, and at which size.

## 2.7.20 — Inlays: surface colours become parts of their own

Split → Automatic · painted regions could only separate colours that stick out from the model, such as ears or a nose. Colours that are only painted on a curved surface stayed on the body.

- **New option: "Sink surface colours into the body as inlays".** Each painted region is pushed a short way into the model (0.6, 0.8 or 1.2 mm) to make a thin part of its own, and the body keeps a pocket of exactly the same shape. Where two colours meet, they share the wall between them. The visible surface is not moved.
- Colours that stick out are still separated first with a flat base, and a pin where one fits. Inlays take whatever is left.
- The push is eased where the surface curves tightly, and a region is left painted on, with the reason, where the model is too thin underneath or the detail is too fine. Patches under 3 mm² stay on the body.
- **The fit is exact, with no clearance.** Print one inlay and its pocket as a test before a full set; your slicer's hole and contour compensation is the place to loosen it.

## 2.7.19 — Automatic colour split works on finely painted models

Splitting a painted figure into its colours with Split → Automatic · painted regions found nothing to separate on detailed models, and listed hundreds of reasons.

- **Fine paint is tidied before the split.** Detailed painting leaves thousands of specks smaller than a triangle, and edges that no longer meet, so there was no clean line to cut along. When the exact paint gives no parts, the split now tries again with one colour per triangle (the colour covering most of it) and says so in the result. On a detailed mesh the difference is a fraction of a millimetre.
- **A part too small for the connector is separated anyway, with a flat join for gluing.** Before, a pin that did not fit meant the colour stayed on the body. The result lists which parts have flat joins.
- Colours that are only painted on a curved surface, with no shape of their own, still stay on the body. They have no flat base to close, and the result says which ones.

## 2.7.18 — The preview shows a modifier's colour

- **A logo coloured by a modifier now appears in the preview.** Every unpainted face of the model whose middle lies inside the modifier is drawn in the modifier's filament, and follows your colour choices like any other colour. Paint still takes priority, as it does in the slicer.
- The preview colours whole faces, so on a coarsely meshed model the edge of the logo can look stepped. The slicer cuts the exact boundary, and the exported file is unchanged by this release.

## 2.7.17 — Models that colour a logo with a modifier

A two-colour box was refused with "has a settings modifier with a filament override". Its logo is not painted on: a second volume, a modifier, names another filament for the part of the body it overlaps. That is a common way to make a two-colour logo or inlay.

- **Modifiers that name a filament now open and export.** The filament is counted as one of the model's colours, takes part in merging, blending and slot assignment like any other, and is written back onto the modifier in Snapmaker Orca, Bambu Studio and OrcaSlicer projects.
- **More modifier settings are kept:** infill and surface patterns, how far infill is tied into the walls, and infill-to-wall overlap, alongside the densities and wall and shell counts already supported.
- The preview still shows the model without the modifier's colour. Step 1 flags this with a "Colour set by a modifier" tag. Settings that have not been reviewed are refused by name, as before.

## 2.7.16 — A colour picker that keeps up, and a shortcut to Quick blend

- **Fixed: the reel colour picker was slow and froze the screen on large models.** Every movement of the picker recoloured the whole model. Now only the picker's own labels follow while you drag; the model is recoloured once you pause or close the picker.
- **Each row of the colour plan has an "Explore other blends for this colour" button.** It opens Quick blend on that colour, so the tool is found where the question arises instead of further down the page.

## 2.7.15 — Quick blend, and tags for what the original file asks for

- **Quick blend (Full Spectrum, step 2).** Pick one of the model's colours and see what your loaded reels can make in its place. Each row is one pair of reels across its whole range, from mostly the first to mostly the second, with the closest step marked. Press a swatch to use it; the preview updates, and one more press removes it. For example, a medium brown reel with a touch of black gives a dark brown without loading a second brown.
- **Tags in step 1 for what the original file asks for.** Under the model colours there is now a row of short tags: whether supports are on, off or painted on the model, the layer height, raft or brim, infill, walls, ironing, pauses, cut-out parts and the printer the file was saved for. Things a print relies on are highlighted. Press a tag to read what it means.
- Quick blend colours are estimates from the colour model, not measurements of your reels.

## 2.7.14 — Very large models open

A 70 MB project with 152 parts and five million triangles sat on "Reading your model…" for minutes and never seemed to open.

- **Fixed: large models with many parts took minutes to read.** The project keeps all its parts in one file, 420 MB once unpacked, and that whole file was being decoded and searched from the top again for every part. It is now decoded once, and each part is found from an index built in a single pass.
- On that model the two slowest steps drop from about 200 seconds to about 5. Smaller models with many parts are quicker too.
- No output changes: the same projects produce the same files.

## 2.7.13 — Remove stray specks of colour

- **New export option under Print options · advanced: Remove stray specks of colour.** Painted models often carry tiny patches of a colour left behind by a fill, narrower than the nozzle can draw. Each one still costs a filament change on every layer it touches. This repaints a patch narrower than 0.5 mm (adjustable) to match the single colour around it.
- It is cautious: a patch beside finely painted detail, on an open edge, or with more than one colour around it is left alone. Only paint changes; geometry is untouched. The download records how many faces were repainted.
- It is off unless you turn it on, and it applies to Full Spectrum exports for Snapmaker Orca, Bambu Studio and OrcaSlicer. Not yet confirmed by a sliced or printed sample.

## 2.7.12 — Bambu Lab P3C

- **The P3C is now a Bambu Studio export option**, with its 0.2, 0.4, 0.6 and 0.8 mm nozzle presets, alongside the H3C. Both come from Bambu's own published profiles, now updated to Bambu Studio 2.9.2.
- Choosing the P3C sets five filament inputs, the PrintTools it ships with. You can change that to 7 with both spare slots fitted, or up to 22 with external AMS units feeding PrintTool 1. Build volume is 256 x 256 x 260 mm.
- The H3C is unchanged: nine PrintTools as standard, up to 24 with external AMS.
- Checked against the official profiles; not yet opened in Bambu Studio or printed on a P3C.

## 2.7.11 — Swatch strips that stay on the bed

The first printed swatch strip came off the bed ten minutes in. It was fifteen small walls, each standing on a footprint of 12 x 4 mm, with a 0.1 mm first layer.

- **Each wall now stands on a wide foot.** The feet are 14 mm deep and join into one long first layer, about three and a half times the contact area. The foot is part of the wall, so nothing has to be placed or dropped onto the bed.
- **A normal first layer:** 0.2 mm at 30 mm/s.
- When photographing a strip, mark the corners of the walls, not the feet.

## 2.7.10 — The prime tower stays on the bed, and shorter swatch strips

- **The prime tower no longer runs off the bed.** The printer profile starts the tower near the back of the bed, and the tower gets deeper with every filament change, so a print with many changes pushed it over the edge and the slicer refused the G-code. Snapmaker exports now start the tower at the front, on whichever side is clear of the model, with the depth of the bed to grow into. You can still drag it in the slicer.
- **Swatch strips are 6 mm tall instead of 16 mm.** That is still fifty layers of every blend, and about a third of the filament changes and print time.

## 2.7.9 — Small patches are no longer striped

A print with striped shallow tops showed even domes, but small details came out as a muddle: the emblem between the buttons and the rims of the collar were too small to hold stripes.

- **Top surface interweave now leaves small patches alone.** Faces of one blend that touch are treated as a patch. A patch narrower than about 3 mm keeps its layer blend, so its colour stays right on average and the nozzle is not asked to draw stripes it cannot fit.
- A blend that is at least 80% one filament still prints such a patch in that filament alone.
- Large shallow areas are striped exactly as before.

## 2.7.8 — What's new, and a clear warning on backlit packs

Packs sold for backlit lithophanes, such as ELEGOO Rilievo and eSUN Lithophane CMYK, are a poor fit for ordinary models: their reels are very translucent and uneven, and they have no black.

- Each such pack now says so on its card, in plain words, before you choose it.
- They are listed below every other pack, whatever their match score.
- Choosing one shows why it is not recommended. It can still be used.

**Test: inner-wall mixing is withdrawn.** Snapmaker Orca stopped with an access violation when slicing it, the same fault an earlier inner-wall cycle caused. The Quick setup and its option are gone. Use Test: three-reel blends.

**What's new.** The version number at the top is now a button. It opens the notes for the ten most recent releases, and shows a dot when the app has been updated since your last visit.

## 2.7.7 — Inner-wall mixing test

A layer blend changes reel from one layer to the next, and that change is what shows as stripes on a wall and rings on a slope. This release adds a test of mixing in the depth of the wall instead.

- **New Quick setup, Test: inner-wall mixing.** Each blend is written as two 40-layer cycles, one for the outer wall and one for the walls behind it. The outer wall keeps to a single reel wherever the blend allows, and the other reels go into the inner walls, where they are seen through it.
- It prints at 0.10 mm layers with five 0.3 mm walls, inner walls first, and Subdivide Mix Layer off. Shallow tops are still striped by Top surface interweave.
- How much of the colour the outer wall carries is estimated from each reel's TD. It is not measured.
- **Slice it before anything else.** An earlier form of an inner-wall cycle stopped Snapmaker Orca on a painted model. If the slicer closes, use Test: three-reel blends instead. Not yet sliced or printed.
- The same option is under Print options · advanced, Fine blend profile, as "Mix in the inner walls".

## 2.7.6 — Shallow tops of three-reel blends

A print of a domed model showed wide rings of single colours across every shallow surface, while the walls were smooth. Blends are made layer by layer, and on a shallow face each layer is a wide band.

- **Top surface interweave now covers three-reel blends.** Flat tops and upward faces within about 30° of flat are painted as narrow stripes of all the blend's filaments, in proportion, instead of being left to the layers.
- **Nearly solid blends print solid there.** Where a blend is at least 80% one filament, those faces print in that filament alone. One stray stripe in eight shows more than the small change in colour does.
- **Test: three-reel blends** now turns the interweave on. The flat-top suggestion also counts three-reel blends.
- Faces steeper than about 30° keep their layer blends, so a long three-reel pattern can still show faint rings on a mid slope. Walls and faces on the bed are unchanged. Stripes have not been confirmed by a print.

## 2.7.5 — Recorded TD values for the ELEGOO Rilievo pack

- The four ELEGOO Rilievo reels now start with a transmission distance read with a TD meter from one set of reels: cyan 1.9, magenta 3.8, yellow 5.1, white 5.5 mm. Blends and pack match scores for that pack allow for the cyan being much more opaque than the rest.
- Reel opacity · TD shows these as "recorded". A value you type replaces it, since reels vary between batches.

## 2.7.4 — Estimated colour match on every pack

- In step 2, Packs, each pack now shows an **estimated colour match** for the model you have loaded, and the closest packs are listed first.
- The score looks at every colour in the model, finds the nearest result the pack can give (one of its reels or a blend of them) and weights the misses by how much surface each colour covers.
- When a pack has more reels than the printer has inputs, the best reels that fit are scored and the card names the ones left out. A saved set of five reels, for example cyan, magenta, yellow, white and black, therefore shows whether this model is better served by white or by black.
- Reel TD values you have entered are used. The score is an estimate for ranking packs, from the same blend model as the preview. It is not a measurement of a print.

## 2.7.3 — Back up my settings

- Step 2, Fine-tune · advanced has a new block, **Back up my settings**. It saves your loaded reels, reel TD values, printed blend samples and saved filament sets to one file, and loads such a file back.
- These are kept only in your browser, so a file is the way to keep a copy or move them to another browser or computer. Nothing is uploaded.
- A file is checked completely before anything changes. Loading replaces only the parts the file holds, then reloads the page, so an open model needs opening again.

## 2.7.2 — A quick setup for the dual-wall test

- Quick setup has a fourth button, **Test: dual wall**. It is the Standard setup with Dual-wall mixing on: colour only in the outer 0.45 mm, with the lightest loaded reel in the walls behind it and the infill. Print one object.
- Dual-wall mixing is still experimental and has not been confirmed by a print.

## 2.7.1 — Swatch strips read from a photo

Printed blend samples (step 2, Fine-tune · advanced) can now be made and read without a colour-measuring device.

- **One strip per print.** A swatch strip is a row of small upright walls, five for each reel pair: pure A, three blends, pure B. The walls touch, so the strip comes off the bed in one piece and in order. Four reels need two strips of fifteen walls.
- **Read from a phone photo.** Lay the strip on its back on white paper, photograph it, then mark its four corners and a patch of the paper. The paper is used to correct the light's colour and the exposure, and each wall's colour is read from its middle. Glare and overexposure are reported.
- **More use from each reading.** A share that lies between two readings on a pair is now read off the line between them, with each reel's own pure wall as the reading at 0% and 100%. Nothing is carried beyond the readings, and a pair with no blend recorded stays an estimate.
- **Fixed: recorded samples were not used when planning blends** with Subdivide Mix Layer on. Whether a calibration matched the current settings depended on the blends already being planned, so it never matched at the moment that mattered.
- A photo corrected against paper is not a laboratory measurement. Readings apply to the named reels and the print settings they were made with, and stay off until you confirm them.

## 2.7.0 — Opacity (TD) in the blend estimates

- Each reel can now carry an optional **TD** (transmission distance): the depth in millimetres at which the filament stops letting light through. It is entered in step 2 under Fine-tune · advanced, in **Reel opacity · TD**, for whichever reels are in use: a pack, a suggestion or your own. A value is remembered for that filament.
- When every reel of a blend has a TD, the colour estimate weights each reel by how opaque it is. A little of an opaque reel in a very translucent one is predicted to show more strongly than its share of layers, which is what prints do.
- A recipe's layer shares are written as before; what changes is the predicted colour, and with it which recipe is judged closest. The suggested reel sets are still ranked without TD.
- With no TD entered, every estimate is exactly as before.
- TD values are not bundled with the filament packs. They are published by makers and communities, for example at 3dfilamentprofiles.com, whose terms do not allow their data to be redistributed. The adjustment is a reasoned estimate and has not been checked against measured prints.

## 2.6.99 — The extension is on the Chrome Web Store

- YAB3D for MakerWorld 1.5.4.0 is published on the Chrome Web Store, and its printer connection has been confirmed against a Snapmaker U1.
- The site's install instructions now lead with the store page ("Add to Chrome"). Installing by hand from the ZIP is kept as a fallback.
- The "Browser cannot connect?" help in Send filament setup to U1 links to the store page.

## 2.6.98 — Fine blend profile keeps the slicer's mixing for two-reel blends

A print with the three-reel setup at 0.10 mm showed three-reel blends working on steep surfaces, but two-reel blends came out pinstriped: the profile had written them as whole layers and turned Subdivide Mix Layer off.

- **Two-reel blends are left to the slicer again**, with Subdivide Mix Layer on, as in a standard export. The profile no longer rewrites the blend table.
- **Three-reel blends keep their layer patterns.**
- **Layers are 0.12 mm**, the thinnest the slicer accepts together with Subdivide. Five walls 0.3 mm wide are unchanged.
- The **Test: three-reel blends** quick setup applies all of this in one press.
- This combination has not been printed yet.

## 2.6.97 — Printer connection through the browser extension; realistic pack colours

- **The YAB3D Chrome extension (1.5.4.0) can now connect the online page to your printer.** With it installed, "Check U1 & review slots" on yab3d.uk works without the local launcher. The first time, the extension opens a page naming your printer's address and asks you to allow it; after that, Check and Send work from the page you already have open.
- The extension only reads the printer's state and filament slots, and sets a slot's filament colour and type label. It refuses every other request and every address that is not a private one. Nothing is requested when the extension is installed.
- The local launcher remains for browsers without the extension.
- **Filament packs without published colours now use realistic stand-ins** for cyan, magenta and yellow, in place of the pure screen colours. A pure cyan is light enough that a slicer matching reels by colour pairs it with a white slot. Previews of those packs are less vivid as a result, and closer to what prints. These are estimates, not measurements.

## 2.6.96 — The local launcher bridges the online page to your printer

- With the local launcher running, **Check U1 & review slots** on yab3d.uk now reaches the printer through it. The work you already have open online stays where it is; you no longer have to reload the model in a local copy.
- The page looks for the launcher on this computer first, and says "Connected through the local launcher" when it uses it.
- The launcher accepts printer requests only from its own page and from yab3d.uk, and still only reads the slots and sets filament labels. Any other website is refused.
- Works in Chrome, Edge and Firefox. The browser may ask once for permission to reach devices on your network. Safari does not allow this kind of connection.

## 2.6.95 — A simpler local launcher for the printer connection

- The local launcher no longer stops with an error when its port is busy: it takes the next free one.
- It opens YAB3D in your browser by itself, and starts in the Workbench with the numbered steps (it used to open the older single-page screen). `--classic` opens that older screen; `--no-open` leaves the browser alone.
- The command shown in "Send filament setup to U1" is shorter: `node yab3d-local.cjs http://YOUR-PRINTER-IP`.
- A hosted page still cannot reach a printer on your home network; that is a browser rule. The launcher is the way round it.

## 2.6.94 — Fine blend profile no longer crashes the slicer; quieter suggestion

- **Snapmaker Orca stopped with "Access violation" when slicing a Fine blend profile export.** The profile wrote each blend with a second layer pattern for the inner walls. That second pattern is the one thing these projects had that earlier, successfully sliced ones did not, so it is no longer written: each blend is now a single layer pattern, the form that has sliced and printed. Thin layers and the five thin walls are unchanged. Re-export any project made with the profile before this version.

- After you press a Quick setup, step 3 no longer suggests turning on Top surface interweave. Each setup already decides whether the tops are interwoven, so the suggestion contradicted it.

## 2.6.93 — Quick setups

- Full Spectrum blends for the Snapmaker U1 has a **Quick setup** row at the top of step 2. One press sets every option of a known combination, and the row shows which one is in effect:
  - **Standard** — two-reel blends, the model's own layer height, Subdivide Mix Layer on.
  - **Test: three-reel blends** — Baked colours with the Fine blend profile (0.10 mm layers, five thin walls); tops left plain.
  - **Test: striped tops** — as Standard, with Top surface interweave in 0.5 mm stripes.
- Each also sets Blend detail to Strong, keeps hue on and turns Dual-wall mixing off. Change any of those options by hand and the row reads "Custom".
- Reels are not part of a setup: choose them as before.

## 2.6.92 — After the first Baked colours print

A test print with Baked colours and Top surface interweave at 0.16 mm layers came out as plain stripes and speckle. These changes follow from it.

- **Baked colours now needs thin layers.** Turning it on also turns on the Fine blend profile (0.10 mm layers, five thin walls). A project with three-reel blends cannot be downloaded without it.
- **Shorter repeats.** A three-reel blend now repeats every 3 or 4 layers at most, down from up to 8. Fewer shades are reachable, so some colours improve less than before, and a colour a pair already matches as well keeps the pair.
- **The option says what to expect:** domes and gentle slopes show rings of the separate reels even with thin layers; it suits upright walls best.
- **Top surface interweave prints stripes, not squares.** The 1.2 mm squares printed as separate blobs. The pattern is now narrow diagonal stripes about one printed line wide (0.5 mm, adjustable from 0.4 to 1.6 mm), so each reel lays continuous lines. Untested in print.

## 2.6.91 — Removing an object no longer re-reads the model

- Deleting or restoring an object, or changing a quantity, used to measure, count and simplify every remaining object again. On a 1.2-million-triangle test project that took 5 to 7 seconds per delete; it now takes about 1 second, in both colour methods.
- Each mesh's bounds, facet counts, support-paint check and painted surface area are now worked out once per open project, and an object's simplified preview mesh is reused when its share of the preview budget changes only a little.
- The first load of a project is not faster: that is where this work is done.

## 2.6.90 — White squares show in the waiting figure

- The waiting figure uses the model's colours, so a white filament drew a row of white squares on a white card and looked like a gap. Every square now has a faint outline.

## 2.6.89 — Baked colours no longer turns olive grey

- With Baked colours on, a dark muted green could be replaced by a plain grey (equal parts cyan, magenta and yellow), because grey was numerically closer and has no hue for "Keep each colour's hue" to compare. Keeping hue now also marks down a blend that gives up most of a colour's saturation, so an olive stays a muted yellow-green.

## 2.6.88 — A friendlier wait

- While a model is read or the view is redrawn, the previous view now stays in place, softened and blurred, instead of the stage going blank.
- The spinner is replaced by small squares that stack up row by row like a print, coloured with the model's own colours. It stays still when the device asks for reduced motion.

## 2.6.87 — Dual-wall depth fix and a toolpath checker

- **Dual-wall mixing now keeps the depth you choose.** A model that carried its own colour-depth setting (for example 5 mm, or 0 for unlimited) silently replaced the outer colour depth. The chosen depth is now written onto every object and part as well, and the interlocking depth is set to 0. Re-export older dual-wall files of such models to get the fix.
- **A command-line toolpath checker** (`tools/check-built-in-toolpaths.mjs`) compares sliced G-code with the exported model and reports which reel the slicer puts on the visible outer wall. A new `--blends` mode judges Baked colours and Fine blend profile exports against their layer patterns. See `docs/toolpath-check.md`. It is not part of the app.
- Both were brought across from the Built-in colours draft. That engine itself is not included.

## 2.6.86 — Top surface interweave leaves the first layer alone

- Top surface interweave also patterned faces that look down, including the face resting on the bed. That turned the first layer into small squares of two reels, which does not stick and can jam a head. It now patterns upward faces only; downward faces keep their single blend.
- The option's note and the flat-top suggestion now say to try it on one small part first, because it prints many small separate patches per layer.

## 2.6.85 — Suggests Top surface interweave for flat tops

- In Full Spectrum blends, YAB3D now measures how much of the blended surface is a flat or nearly flat top. When it is a tenth or more, step 3 opens with a note saying so and a **Turn on Top surface interweave** button. "Not now" dismisses it.
- It suggests the option; it does not turn it on by itself, because the option is still experimental. Three-reel blends and gradients are not counted, since interweave leaves those to the slicer.

## 2.6.84 — No separate agreement tick

- In Full Spectrum blends, step 3 no longer asks you to tick "I have checked the colour mapping…" before the button will download. Pressing **Download project** is the confirmation.
- When the set uses approximate colours, step 3 says so in a sentence: "Some colours are approximate and will look different from the original. Downloading accepts those changes."
- A new **See what each colour becomes** button in step 3 goes back to the list of colour changes.

## 2.6.83 — The 3D view says what it is showing

- In Full Spectrum blends, a caption above the Original / Applied / Suggested switch now names the view and shows its reels: "Applied · 4 reels + 1 blend. This is what will be downloaded." or "Suggested · not applied yet · 4 reels + 5 blends. Press Apply palette to use this set."
- The Suggested caption is outlined so a preview is not mistaken for the set that will be exported.

## 2.6.82 — A wider panel and a shorter pack chooser

- On wide screens the left panel now grows with the window, up to 580 px, instead of staying at 404 px.
- Picking a filament pack folds the list down to that pack, with **Choose a different pack** to bring the list back. The list no longer scrolls inside the panel, and shows in two columns on wide screens.
- The "Preview on the model" button is gone: choosing a pack or its reels already previews it, and the bar at the bottom applies it.
- On wide screens the three method cards sit side by side.

## 2.6.81 — Fine blend profile (experimental)

- A new export option for Snapmaker Orca, in step 3 under Print options: **Fine blend profile**. One switch sets 0.10 mm layers, five walls 0.3 mm wide and Subdivide Mix Layer off, and restores your previous layer height and Subdivide choice when turned off.
- With it on, every blend is written as two layer patterns: one for the outer wall and an offset one for the walls behind it, so each outer stripe is backed by another reel wherever possible. With translucent filament the colours then mix in depth as well as in height. The shares of each reel are unchanged.
- Two-reel blends can use repeats of up to 10 layers in this profile; three-reel blends (Baked colours) use it too.
- Only the blend table and those print settings change. Geometry and paint are untouched. It cannot be combined with dual-wall mixing.
- Prints slower. Not yet confirmed by a slice or a print.

## 2.6.80 — A shorter Colours step

- Once a method is in use, the three method cards shrink to one line with a **Change** button.
- **Blend the extra colours** now reads top to bottom: reels to load, the suggested set, then what each colour becomes. Only the chosen set is shown; **Compare other reel sets** brings back the alternatives. Blend detail, Baked colours, slot order, the blend editor, important colours, PETG interface, colour preferences, Spool Studio and printed samples are together under **Fine-tune · advanced**.
- **Merge similar colours** leads with "What each colour prints as". A new button, **Merge the closest colours for me**, switches to repainting and gives the two closest colours the same filament until the model fits the printer; it says what it merged, and Reset assignments undoes it. Removing a colour and PETG support are folded below.
- The duplicate "Use this palette" button is hidden; the bar at the bottom applies the palette.

## 2.6.79 — Guided steps

- The Workbench is now four numbered steps down the left side: **1 Model, 2 Colours, 3 Check, 4 Download**. A tick marks each finished step, and a bar at the bottom of the panel always shows the one next action, with Back beside it.
- **Step 2 asks one question.** It says how many colours the model uses and how many the printer holds, then offers three plain choices: Blend the extra colours, Merge similar colours, or Swap reels mid-print. Blending is marked Recommended when the model has more colours than the printer. "Keep every colour and sort it out in the slicer" sits underneath.
- **Step 3 leads with the check.** What will be downloaded and the confirmation come first; layer height, Subdivide Mix Layer, interweave, dual wall and filament presets are folded under Print options · advanced. The fold opens by itself if one of them has a warning.
- **Downloading happens where you are.** On step 3 the bar's button downloads the file, or lists the choices when there are several plates.
- Paint, Split and Plates are grouped under Edit. From any of them the bar returns to the step you were on.
- The Model step no longer shows the "extra need a solution" buttons; it says in a sentence what step 2 will sort out.
- Simple view is unchanged. Nothing in the conversion engines changed.

## 2.6.78 — Baked colours: three-reel blends (experimental)

- Full Spectrum blends has a new option under Blend detail: **Baked colours**. With it on, a colour can be mixed from three reels instead of two, where that comes closer. From cyan, magenta, yellow and white this reaches skin tones, browns and muted shades that no pair can.
- Each three-reel blend is written for Snapmaker Orca as an explicit run of layers: which reel prints each layer of a short repeat (up to 4, 6 or 8 layers for Standard, Strong and Finest). Reels are spread through the repeat so no reel prints more layers in a row than its share needs. Nothing in the model's geometry or paint changes.
- A pair is still used wherever a pair is as close. Two-reel blends are written exactly as before.
- The blend editor now accepts a third filament for Snapmaker output too.
- These repeats are whole layers, so thin layers (0.08–0.12 mm) blend them best. Subdivide Mix Layer does not divide them.
- Still at most 12 blended colours per export on the U1. Not yet confirmed by a slice or a print.

## 2.6.77 — Models from later plates land on the plate in Full Spectrum

- Opening one plate of a multi-plate project and switching to Full Spectrum blends showed the models beside the bed, because a single copy kept its position from the source file. A single set that sits outside the plate is now centred on it, in the preview and in the export. Sets already on the plate stay exactly where they were.

## 2.6.76 — Top surface interweave (experimental)

- Full Spectrum blends has a new export option in Settings: **Top surface interweave**. On flat tops, shallow slopes and the matching faces underneath, a blended colour is painted as a fine chequer of its two filaments, in proportion to the blend, so it mixes across the surface. Walls keep mixing by alternating layers.
- The pattern size is adjustable from 0.8 to 2.4 mm (default 1.2 mm). Faces within about 30° of flat are treated as tops, judged with the object as it sits on the plate.
- Only paint changes: no geometry is added or moved. Gradients and three-filament blends are left to the slicer.
- Not yet confirmed by a slice or a print. The 3D preview does not show the pattern.

## 2.6.75 — Warn about thin layers with Subdivide Mix Layer

- When Subdivide Mix Layer is on and the regular layer height is 0.10 mm or less, Settings now says that the slicer will warn about divided layers being thinner than the printer supports, and gives the two ways out: a taller layer with Subdivide on, or Subdivide off at the thin layer.
- The exported defaults are unchanged: the model's own layer height with Subdivide on.

## 2.6.74 — Keep each colour's hue

- Full Spectrum blends now prefers a blend of the right hue over a paler or greyer colour that is numerically closer. With cyan, magenta, yellow and white loaded, a light green is matched by cyan and yellow, where before it was matched by yellow and white and came out pale yellow.
- The preference only applies to clearly saturated colours, so pastels and skin tones are matched as before.
- It is a tick box under Blend detail in Colours, on by default, and is used by both the palette suggestions and the final plan.

## 2.6.73 — A simpler filament pack chooser

- Packs are a pick-list showing each pack's full name and its colours, in place of a dropdown that cut the name off.
- Reels are compact chips you tap to include or leave out.
- Choosing a pack, or changing its reels, previews on the model straight away.
- Compare smaller options, the comparison print, pack details and "I own this set" are folded under More options.
- The three source tabs fit on one line as Suggest, My reels and Packs.
- With four reels selected the panel says that a four-reel pack has room for only one of black or white.
- The side panel is a little wider on large screens.

## 2.6.72 — Choose which plates to open

- Opening a multi-plate project of 40 MB or more now lists its plates first, with thumbnails, object names and approximate sizes. Tick the plates you want and only those are loaded.
- The list is read from the project's small settings files, so it appears almost immediately even for a file too large to load whole.
- The plates you leave out are simply not part of this session. Your file on disk is not changed, and the kept objects, including their painting, are byte-for-byte the originals.
- Open everything keeps the previous behaviour. Reopening a saved session and reloading after an edit never ask again.

## 2.6.71 — Open larger projects

- A single project can now be up to 512 MB as a file, and each model inside it up to 480 MB unpacked. The previous limits were 96 MB and 256 MB.
- Batch conversion keeps its 96 MB per-file limit, because it holds many projects in memory at once.
- What a browser tab can actually hold still depends on the computer's memory. A file whose single model unpacks to more than 480 MB is refused with a message that says so; that ceiling is the browser's own limit on text length.

## 2.6.70 — Stronger blending when reducing colours

- Full Spectrum blends has a **Blend detail** setting in Colours. Strong, the new default, lets the planner use nine ratios (17% to 83%) and up to 10 blended colours instead of three ratios and six. Finest uses 5% steps and up to 12. Standard is the previous behaviour.
- Both the palette suggestions and the final colour plan use the chosen detail, and it is saved with your other colour choices.
- Finer ratios repeat over more layers and can show as faint bands; the setting says how many layers each level repeats over.

## 2.6.69 — Dual-wall mixing for real models (experimental)

- Full Spectrum blends has a new export option, in Settings: **Dual-wall mixing**. Each colour is printed only in the outer wall, to a depth you set; the walls behind it and the infill use one inner filament you choose from your loaded reels.
- Works for Snapmaker Orca, Bambu Studio and OrcaSlicer projects. The export gives every outside face explicit paint, moves each solid part onto the inner filament, and sets the slicer's paint depth. Geometry, supports, seams, modifiers and cutouts are untouched.
- The option records what it did in the exported file. It has not been confirmed by a slice or a print: check the sliced wall colours before printing.

## 2.6.68 — One workspace

- The start screen and the Quick / Full studio picker are gone. The app opens straight into the workspace, with Open a model, the samples and Reopen in front of you.
- Quick conversion lives on as **Simple view** in the App menu: it hides the tool rail and shows only destination and export settings. The preference is remembered, and anyone who had chosen Quick conversion before starts in Simple view.
- Convert and Full Spectrum are presented as two colour methods for the same model, **Solid colours** and **Full Spectrum blends**, chosen in Colours.
- Before a model is open, the header button reads "Open a model" and opens one.

## 2.6.67 — Hand placement everywhere

- Full Spectrum blends now supports moving objects by hand, with the same checks, Undo and Redo. Positions carry between the two colour methods.
- Type an exact position for the selected object's centre, in millimetres from the front-left corner, in Move, turn & resize.
- Touch drags on a phone or tablet move the selected object.

## 2.6.66 — Move objects by hand

- In Convert, drag a selected object across the plate to place it. Positions then stay fixed: new copies pack around them, and Auto arrange releases them and repacks everything.
- A drop is refused, and the object returns, when it would sit closer to another object than the plate spacing or on the area reserved for the prime tower. Objects are kept on the bed.
- Positions are part of Undo and Redo, are kept per plate, survive turning, repainting and repairing the object, come back when the model is reopened, and are cleared when a different file is opened.
- Dragging anywhere else, or on an object that is not selected, still orbits the view.

## 2.6.65 — Turn by any angle

- Tip and Spin now use an angle you enter, from -360° to 360°, instead of fixed quarter turns. Quarter turns remain exact.
- The status line after an export reads "2 filaments" and "1 compatible print setting", and shows its full text on hover when it is too long for the bar.
- Originals hidden from Plates after a paint, repair or turn stay hidden when the model is reopened.

## 2.6.64 — Painted objects stay put

- Painting a whole object no longer moves it to a corner of the plate; it keeps its position, as repair and turn already did.
- The original of a repainted or repaired object is kept for Undo but no longer listed in Plates with a Restore button.
- Painting an object twice no longer names it "coloured · coloured".
- File pickers in dialogs match the other controls.

## 2.6.63 — Polish from a click-through

- Quick conversion's header button downloads directly again for single-plate projects instead of opening the Export menu.
- Batch conversion is laid out as a form of readable width, and the header says "Batch conversion" while it is open.
- Redo's icon was missing on phones.
- Copy controls in Objects take two rows instead of four.
- Help is reorganised into short sections: the tools, working with objects, splitting in detail, keyboard, and your last model.

## 2.6.62 — Click a selected object to open it

- Clicking an object that is already selected now opens its Objects panel (copies, Turn & resize) from any tool. Dragging to orbit does not.

## 2.6.61 — Resize objects

- Resize a selected object from 10% to 1000% in the Turn & resize group. The panel shows the current and resulting dimensions before you apply.
- Scaling is uniform, so painting follows the surface unchanged. Pins and sockets added earlier are resized with the object; check their fit afterwards.
- An object that no longer fits the bed stays visible with the existing layout warning.

## 2.6.60 — Turn objects for printing

- Select an object to lay it flat on its largest flat face, tip it a quarter turn about X or Y, or spin it a quarter turn on the plate. All copies of that object turn together and keep their painting, modifiers and cutouts.
- Lay flat only offers faces the object can actually rest on and says so when there is none, for example on a rounded model.
- Earlier orientations are kept for Undo and Redo but no longer appear as removed objects in Plates.
- "1 source colour(s)" now reads "1 source colour".

## 2.6.59 — Redo

- Add Redo beside Undo in the model toolstrip, with Ctrl/Cmd+Shift+Z and Ctrl+Y. It replays undone plate edits (copies, removals, arrangement) and model edits (splits, repairs, painted objects) in the order they were undone.
- A new edit clears the redo trail. Redo is unavailable while a colour or split edit is waiting to be applied.

## 2.6.58 — Reopen with your colour choices

- Reopening the last model now restores colour work too: slot arrangement, repaints and filament profiles in Convert; reels, blends, priorities and palette choices in Full Spectrum.
- A model last used in Full Spectrum reopens in Full Spectrum.
- Unapplied previews are still not kept. If saved colour choices no longer fit the model, it opens without them and says so.

## 2.6.57 — Reopen your last model after a reload

- Keep a copy of the last opened model in this browser. After a reload or a closed tab, a prompt offers to reopen it with its applied model edits (splits, repairs, painted objects), destination, plate and quantities.
- Colour assignments, Full Spectrum palettes and unapplied previews are not restored. The prompt says so.
- Forget removes the stored copy. A switch in Help turns the feature off and deletes anything stored. Nothing is uploaded.

## 2.6.56 — A slimmer studio and one Export button

- Replace the six large tool tiles with a narrow rail (Project, Colours, Paint, Split, Plates, Settings). Model colours shrink to one line of swatches. Panels gain roughly 340 px of height on a 900 px window; on a phone the tools fit one row without sideways scrolling.
- Offer every download from one Export button in the header: this plate, all plates in one 3MF, or a ZIP of print jobs. The separate save buttons in Plates are gone.
- Present Split as three steps: choose a method, preview the pieces, connect them. Connector dimensions and mesh repair are folded away until needed.
- Start editing straight away when Paint or Split is opened with a single object on the plate.
- Add a Tips switch at the foot of the rail. Explanations are hidden by default in the studio; status, warnings and Quick conversion keep their text.
- Keep Open model visible in the header on wide screens, say "Finish edit to export" while an edit is pending, list keyboard shortcuts in Help, and fix "1 objects".

## 2.6.55 — Find a larger-part cut when curved joins cannot close

- Try one straight cut through a substantial narrow section when automatic shape-region splitting finds no detachable parts. Preview the pieces and checked connectors before applying.
- Preserve fine paint boundaries while matching neighbouring triangle edges. Validate closed pieces and source volume before accepting the cut.
- Show the actual blocking reason when no split is possible, ahead of informational notes about small details.

## 2.6.54 — Show and select the repaired model

- Exclude objects with quantity zero from every plate arrangement. Repair keeps the original resource for Undo, but only its replacement is drawn, selected and exported.
- Make the preview worker use the same visible objects and bounds as export. This removes the overlapping old geometry that could make a repaired mesh appear damaged and send the original back to the splitter.
- Keep grouped positions when replacing a whole object; arrange separately when original copies remain. Ignore stale canvas selections for removed objects.

## 2.6.53 — Repair meshes in the studio

- Add Repair mesh in Split & connect and directly on mesh-related split failures. The repair runs locally, preserves retained triangle painting and supports Undo.
- Remove redundant and zero-thickness faces and separate suitable pinched edges with adjustments limited to 0.001 mm. Reject unsupported holes, conflicting paint and ambiguous joins without applying partial changes.
- Recheck the generated 3MF before applying the repair. The supplied alien passes all edge checks after repair and retains its four colours; automatic body-part separation still cannot close its proposed joins.

## 2.6.52 — Clear split results

- Keep the outcome of a split visible above the tool settings when selecting objects or changing features. An unsuccessful split explicitly says “No split made” and includes the reason.
- Confirm the number of new parts only after an edited model loads successfully. Dismiss, Undo, a new edit or a new model clears the previous result.
- Preserve the mesh checks: this update does not repair or separate the supplied alien's damaged mesh.

## 2.6.51 — Visible tools and quick conversion

- Choose Quick conversion or Full studio at launch; optionally remember the choice. Change workspace without reopening the model.
- Put six large labelled feature buttons on the left, with actual used model colours and swatches visible above them. Keep existing conversion, Full Spectrum, plate and export capabilities.
- Default automatic splitting to substantial geometry regions, preserving their paint. Keep painted-region splitting as a separate option; show unsafe joins and mesh-repair reasons before Apply.
- The supplied alien is rejected for automatic assembly splitting because its original mesh has 22 non-manifold edges. The new mode does not yet produce a head/arms/legs assembly from that file.

## 2.6.48 — Shape selection

- Detect geometric regions independently of paint, review highlights, combine selections and undo selection changes.
- Recolour selected regions or separate suitable joins with matching pin/socket, fit settings and pin-up orientation. Preserve original paint elsewhere; reject unsupported seams without applying the edit.
- Give active shape editing more space on mobile and larger connector/action touch targets. See [release details and limits](docs/shape-selection-release-2.6.48.md).

## 2.6.1

- Publish the reviewed ZIP/texture imports, U1 profile and filament-preset matching, Full Spectrum cutouts, slot arrangement, copies, layer-height choices and compact workspace.
- Fix filament label/dropdown spacing and align colour-comparison arrows with the swatches.
- Include the verified U1 brim slicing fix and the reviewed filament-setup sender. Real-printer metadata writes still need physical verification; the local launcher now loads the production app.

## 2.6.1-preview.8

- Compact the Full Spectrum desktop workspace by roughly 15–20%: smaller controls, spacing, headings, swatches and preview, while retaining mobile touch targets and the persistent action bar.
- Collapse printer setup once a model loads; keep the file name, printer-settings summary and plate selection directly accessible.

## 2.6.1-preview.7

- Full Spectrum U1 exports now offer designer, printer-preset and custom regular layer heights, with source-to-output values and nozzle-range validation.
- Palette suggestions show original and suggested swatches side by side; the selected comparison has a clearer heading.
- U1 filament sending shows explicit prerequisite, connection, progress and verified-result states. Checking is disabled until a palette is applied, with a shortcut to Apply palette.

## 2.6.1-preview.6

- Fix Snapmaker Orca brim-generation access violations from object-level support-speed overrides. Preserve the slowest selected-object support speed at project scope; keep geometry, blends, cutouts and brims.

- Full Spectrum: persistent preview, palette and export actions; compact palette alternatives and collapsible colour, slot and copy settings. Full colour comparisons remain beside the preview.

# Changelog

The version shown on the page comes from `VERSION` in `web/convert-page.js` (and
`VERSION` in `web/recolour.js`), and is surfaced as a badge in the header and in
the collapsed "What's new" block in the footer. Bump those constants and add a
section here together.

## 2.6.1-preview.5 — U1 setup and Full Spectrum workflow (review only)

- Equal-width mode buttons with wrapping labels; pale warm model colours such as #F7E6DE are labelled Light beige.
- The export section explains pending palette selection and offers Apply this palette in place.
- Full Spectrum U1 exports support 1–64 requested copies with adjustable gaps. Preview, thumbnail and export share the bed layout; requests beyond the planning allowance are blocked.
- Send the applied four-slot palette directly to a compatible U1 through Moonraker: read-only connection check, explicit review, fresh idle/capability checks, read-back verification and no automatic retry after uncertain writes. Linked Spoolman slots are blocked to avoid assigning usage to the wrong reel.
- A downloadable Node.js local launcher provides the same review app with a loopback-only, restricted metadata connection when browser-to-LAN access is blocked. No Spool Studio account is involved.
- Hardware validation so far is read-only on a paxx U1; write and failure paths are covered by simulated printer tests. A supervised metadata send remains to be checked by the user.

## 2.6.1-preview.4 — Colour comparisons and palette slots (review only)

- Larger original and predicted colour swatches in palette suggestions and the preview summary, with readable names, hex values, ratios and change labels.
- Arrange a selected model palette into physical printer slots. Moving a colour swaps the occupied slot and updates recipe references without changing the predicted shades.
- Applying the arrangement keeps its physical slots and blend recipes in the exported project; changing the arrangement requires export review again.

## 2.6.1-preview.3 — Bulk layer-height choices (review only)

- U1 bulk conversion defaults to preserving each designer’s regular layer height,
  with standard nozzle-preset and custom-height alternatives. The layer choice is
  independent of carrying other compatible print settings.
- Show source and output heights, reasons for nozzle-related adjustments, and
  object overrides before conversion. Custom values outside any selected nozzle’s
  supported range block conversion. Reports include the applied heights.
- Global and object settings use the same height calculation as the review.
  First-layer heights retain the existing separate compatibility checks.

## 2.6.1-preview.2 — Textured model colour import (review only)

- Full Spectrum now opens native negative-cutout projects and preserves cutout
  roles and placements during recolouring, blends and cloning. Cutters do not
  require filament slots. The preview explains that cuts are applied by the
  slicer; unsupported Prusa cutout export is blocked before download.
- Import static, uncompressed GLB 2 models with embedded base-colour textures,
  material colours or vertex colours; import triangulated OBJ + MTL + PNG/JPEG
  texture ZIPs and standard vertex-colour 3MFs, including per-corner colours.
- Reduce appearance to 2–16 editable filament colour groups using surface-area
  weighted colour clustering. Compare sampled source and reduced colours in 3D,
  confirm the source up axis and intended height, then continue into the main
  converter or Full Spectrum without uploading the model.
- Prepared 3MFs assemble the source parts into one indexed painted mesh. Every
  triangle is retained; only the preview is simplified. Texture samples and
  per-corner gradients become one colour per face, so small details may change.
- Decode only local embedded/bundled PNG/JPEG images, sample textures at up to
  4096 pixels per side, and cap inputs at 96 MiB / 2.5 million triangles.
  External images, compressed/sparse geometry, animation, transparency and
  unsupported material/geometry extensions fail explicitly. OBJ polygon faces
  must be triangulated first. This does not perform mesh repair or import slicer
  supports/process settings in the appearance-only workflow.
- Verified the supplied Hi3D robot GLB and OBJ ZIP in the browser and round-tripped
  its 1,981,484-triangle colour 3MF through palette reduction. Synthetic exports
  cover all four supported destination formats.

## 2.6.1-preview.1 — Profile matching and ZIP bundles (review only)

- Drop a ZIP bundle to discover its 3MF projects without expanding unrelated STL
  files. Analyse source family/printer, nozzle, materials, unused entries,
  dimensions, U1 planning fit, cutouts and custom layer actions before conversion.
- Bundle official Snapmaker Orca v2.4.0 material and process data. Match the source
  nozzle or choose 0.2/0.4/0.6/0.8 mm; select the nearest process and constrain
  transferred layer heights to its nozzle limits. Blend export remains 0.4 mm.
- Retain slower absolute source speeds/accelerations and cap higher ones to the
  chosen destination process. Automatic/relative values keep destination defaults.
- Choose filament presets from the source project, the U1 catalogue or a resolved
  JSON import. Carry reviewed material properties across U1/Bambu/Orca/Prusa;
  omit foreign machine commands and report incomplete portable preset data.
- Include the selected profile, nozzle, materials and adjustments in batch reports.
  Unsupported material/nozzle combinations fail explicitly instead of using PLA.

## 2.6.0 — Full Spectrum palettes and converter improvements

Promoted the reviewed converter and Full Spectrum workflow to production.
Choose original model colours to load and blend the remaining shades, or work
with four fixed loaded filaments. Suggested blends show the predicted colour
changes and require acceptance before export. Spool Studio sharing, unused
filament selection, spare U1 slot assignments, native negative cutouts and
U1 bed-edge clearance are included. Blend predictions remain uncalibrated
estimates; the U1 reel-change tool remains explicitly experimental.

Development and validation notes for this release follow.

Full Spectrum review 2.6.0-preview.5 disables Applied until a palette has
actually been applied. Changing model search choices restores the Original
view while suggestions are recalculated, and shows a pending-selection message
instead of interpreting the placeholder reels as unresolved model colours.

Full Spectrum review 2.6.0-preview.4 has two starting modes. The default
model-first workflow compares original-colour sets and blends the remaining
colours, with Keep exact controls and an optional owned-filament filter.
Loaded-filament mode fixes all four reels (including CMYK) and computes only
their results. The palettes stay separate across mode changes. Model ranking
prefers exact matches, then colour error weighted by painted-facet counts as
an approximate prominence signal, not measured surface area. Approximate
results still require explicit application and acceptance before export.

Main converter review 2.6.0-preview.7 offers all four physical U1 slots even
when a file contains fewer colours. Arrange slots preserves the chosen numbers
through unused-colour cleanup; unassigned gaps use neutral placeholder entries
with no model parts painted to them. Repaint mode still offers only actual
source colours. Moving onto an occupied slot swaps colours as before.

Main converter review 2.6.0-preview.6 keeps a 4 mm U1 bed-edge clearance
for spiral lifting, in addition to clone spacing and print-addition allowances.
The exported filament diameter count now matches the selected colour count,
preventing a phantom unnamed filament preset in compacted U1 projects.

Main converter review 2.6.0-preview.5 allows native negative cutout volumes.
Snapmaker, Bambu and Orca exports retain the cutter meshes, volume roles and
component transforms, including on clones. Bambu uses a native project for
these selections. Cutting tools are excluded from printable layout bounds.
Prusa multi-volume output and Full Spectrum cutout recolouring remain guarded;
the page explains that browser previews do not perform Boolean subtraction.
Files with custom layer actions now display a reminder that printer-specific
pauses/G-code must be recreated in the destination slicer.

Main converter review 2.6.0-preview.4 deselects unused filament entries by
default and lets each one be restored with a checkbox. The export compacts the
selected palette and remaps painted facets and part defaults together. Usage is
checked across the whole file; process-selected slots are conservatively kept,
and uncertain paint or modifier usage leaves the palette intact. Changing the
selection resets assignments and invalidates any previous download.

Review 2.6.0-preview.3 adds explicitly labelled approximate blend palettes when
close reproduction is unavailable, including a choice using the loaded reels.
Each card lists original and predicted colour swatches/names and its recipe;
applying an approximation requires explicit acceptance of the changed colours
before export. Close matches remain separate. Approximate blends are ranked
with CIEDE2000 and keep distinct source shades from collapsing onto one blend.
Model loading and palette searches now show a small animated lime orb, with
reduced-motion support and text status. The animation is an original CSS effect
inspired by the Libraries.dev orb reference; it adds no runtime dependency.

Full Spectrum review 2.6.0-preview.2 now uses Prusa FDM Mixer v7 for layer-colour
predictions, with the upstream MIT licence and fixed revision included. The
palette search checks four-reel combinations together, keeps only complete
predicted coverage, and shows no suggestions or Apply button when none qualify.
Large libraries use a diverse pool of at most 32 candidates plus locked reels.
Preview and exported virtual colours use the same predictor; native two-reel
25/50/75% recipes remain unchanged. The model is calibrated upstream on
Prusament PLA, not validated on the user's filaments or printer. See
docs/full-spectrum-research.md for findings and verification.

Added Loaded vs Recommended filament sets. Without a stock library, the page
suggests named approximate colours; with Spool Studio, it searches available
filaments of one material. Slots can be locked. A bounded background search
scores individual source colours equally, considers the exporter's blend rules,
and labels predictions as estimates. Comparing a recommendation never changes
loaded slots or permits export until applied. Stock, selection and slot changes
cancel stale searches. Blend differences now include virtual palette colours
instead of showing "unknown" for a valid mixture.

Simplified Full Spectrum into printer/model, loaded filaments, visual comparison
and export. The preview now comes before the expandable colour mapping and blend
recipes. Original, loaded-reel and predicted-blend choices explain their effect
and switch the preview back to the result. Plate/object selection and experimental
reel-change planning remain available in expandable sections. Review consent stays
next to export and is cleared whenever the treatment changes.

Added direct Spool Studio stock sharing under Loaded reels, using Strata's
one-time consent flow. Connect, approve sharing in Spool Studio, then choose
filaments per slot and apply their colour/material. Exact origin, popup, nonce
and payload checks protect the transfer. Cancellation, timeout and popup closure
remove listeners; imported stock stays in tab memory. Saved-data JSON import
remains as a fallback. Neither route imports account credentials or print profiles.

Corrected Organic support-style translation: Snapmaker/Orca serialize `organic`,
Bambu serializes `tree_organic`. Covered project and object settings in every
destination. Also guarded export rendering while colour analysis is pending.

The real alien slice now parses Orca's object-definition/fan-off preamble and XY
arc-plane commands. It correctly refuses printable export: 59 layers deposit
five colours, first at layer 406 (81.20 mm); three palette entries are unused.
Infeasible jobs now retain a downloadable explanation and analysis.

Added a separate slice-only project export and U1 G-code postprocessor. It remaps
logical tools, heaters, tool fans and pre-extrusion indices to four physical heads,
inserts layer-boundary M600 pauses and downloads a companion change sheet. An
independent replay checks every source command, physical tool index and pause
location before a file is offered. Unused slice palette entries are reported and
excluded from the reel load. Work runs in a cancellable worker with stale results
and download URLs discarded. Existing pauses and unsupported commands are refused.

The Full Spectrum destination selector is now first, explaining U1's four slots
and distinguishing other slicer formats from a particular printer. The U1 swap
controls are shown only for that destination. Slice-only projects keep the original
palette and designer settings, regardless of recolouring choices, with thumbnails.

Validated automated two-pause cases, failed/tampered inputs, cancellation,
desktop/mobile layouts, and real alien project preparation. The installed
Snapmaker CLI still crashes during plate initialisation. The user confirmed native
GUI slicing and supplied its G-code; physical printer validation is outstanding.
The reel-change feature is included in v2.6.0 with its experimental label.

## 2.5.1 — retain custom settings when Snapmaker loads its preset

Restored the process override metadata required by Snapmaker Orca's preset
importer. The shared exporter wrote the correct values but omitted this list,
allowing a matching installed preset to replace transferred quality, strength,
support and adhesion settings. This applies to single-file, bulk and Full Spectrum
Snapmaker exports. The list is rebuilt from reviewed destination settings; foreign
machine or filament overrides are not imported. Explicit support Off still wins.

Regression checks cover supports, seam, infill, shells, layer height, rafts,
Prusa aliases and settings opt-out. A real six-copy Frankenstein browser export
contains both the designer values and their override declarations. Native
Snapmaker GUI confirmation is still required; archive checks alone do not prove
the slicer's final loaded state. Previously downloaded files need re-exporting.

## 2.5.0 — bulk conversion

Added Bulk conversion alongside Single file on the existing homepage. Add files
in any supported source format, select one destination and download a ZIP. Each
plate is exported separately with its existing objects/copies, filament order,
compatible settings and rendered thumbnails. Multiple files selected through the
normal picker or drop zone now open the batch instead of using only the first.

Files run sequentially in fresh workers; ZIP assembly also stays off the main
thread. Failed files or plates are reported while successful ones still export.
Stopping keeps completed outputs. Readable and JSON reports identify outputs,
failures, skipped/unprocessed plates, transferred values and recognised settings
omissions. Duplicate filenames cannot overwrite one another. Limits are 50
sources, 96 MB per input and 256 MB of completed outputs per ZIP.

Validated real browser exports to all four destinations, mixed-source input,
multiple plates, duplicate filenames, corrupt input, cancellation and a real
Frankenstein export with its designer settings. Checked desktop/mobile layouts,
light/dark themes and return to the original single-file converter.

## 2.4.4 — designer settings and print-aware clone spacing

Expanded browser settings transfer for quality, strength and supports across all
four destinations. Compatible settings are selected by default. Per-object
overrides travel with every copy, including seam placement, shell counts, infill
and its anchors, support placement, interface distances and raft settings.
Prusa names and supported enum values are translated explicitly. Transfer details
show the recognised settings that cannot be carried to a destination. Hardware,
temperatures and machine G-code continue to use the destination profiles.

U1 Fill plate now reserves a 60 × 70 mm tower corner instead of full-height side
strips. The reported Frankenstein fits six at 5 mm spacing, with a 3 mm support
allowance. Clone spacing includes explicit outer brims, raft expansion and skirts;
automatic support reach is an estimate and automatic brims need a final slicing
check. Painted support enforcers remain enabled on every copied U1 object unless
the user explicitly switches support off.

Validated shared settings through all 16 format pairs, real browser export and
native Bambu Studio/PrusaSlicer import and re-save. Snapmaker Orca CLI validation
could not complete: the installed command-line importer crashes on both this
candidate and the previous release. These checks do not replace slicing a plate.

## 2.4.3 — compact preview, website address and source credits

Added a visible yab3d.uk link above the title on both pages, including when
visiting through the original Netlify address. Expanded the credits to identify
FilamentMixer's blend coefficients and the format/algorithm references used by
later features. Both pages now link to the third-party notices.

The converter's 3D viewer starts collapsed behind a Show 3D preview button,
with no empty canvas or inactive view controls taking up space. It can be
hidden again, and rendering remains on demand for large models.

## 2.4.2 — U1 fill-plate placement and copy colours

Fixed Fill plate using the source printer's bed dimensions for a Snapmaker U1
export. U1 layout, preview, thumbnail and export now share its 270 × 270 mm bed
and height limit. Other targets retain their editable planning area.

Native Orca exports give every copy its own object and filament metadata while
sharing the mesh. This preserves the base colour on every copy and restores the
original converter's copy structure. Thumbnail plate metadata now lists every
instance, including shared instances in printer-independent Bambu models.

Validated with the reported Frankenstein source: four copies at 5 mm spacing
with tower room, each within the U1 build volume and with green in slot 3.

## 2.4.1 — simpler filament assignment

Removed the separate Exchange row. Choose a slot beside each colour and the
other colour moves automatically; Reset assignments restores the original mapping.
Shortened the instructions for arranging slots and repainting colours.

## 2.4.0 — arrange filament slots without changing a colour

The assignment table could only repaint: sending green to filament 3 printed
green *in black*, because the file kept its palette and re-pointed the paint at
another filament. That is right when the point is to change a colour and wrong
when the point is to match the spools in the printer, which is what most people
open it for. The table now has two modes, and the one that keeps your colours is
the default.

- **The tool is now YAB3D — Yet Another Bloody 3D Tool.** The converter and the
  Full Spectrum page carry that name in their headings, page titles and meta
  tags, and the subtitle says what it does: convert, recolour, arrange. Only the
  name changed: the repository, <https://yab3u1.netlify.app>, the module names and
  the local-storage keys are the ones they always were, so saved themes and reel
  setups survive, and earlier entries in this changelog keep the old name.
- **Arrange slots (the default) keeps every colour where you can see it.** The
  palette itself is rearranged: every colour travels to the filament it was sent
  to and the paint follows it, so the model prints exactly the appearance it had.
  The map is a bijection, so sending green to filament 3 gives the white that was
  in 3 back to the slot green left — nothing is merged, nothing is lost, and a
  destination that is already taken displaces its colour rather than colliding
  with it. A permutation that merges two colours, or names a filament the file
  does not have, is refused with a sentence instead of written.
- **Repaint colours is the old behaviour, kept and named.** A source colour is
  printed in the destination filament's colour, several colours may share one
  filament, and the model's colours change. An engine call that names no mode
  writes exactly the bytes it always did; the two modes keep separate maps, so
  looking at one never destroys the other, and switching modes discards a
  download (or an export still writing) that belongs to the old one.
- **Every swatch now reads as words as well as hex.** Source rows, destination
  options and both exchange controls name the colour (`Green #3F8E43`) from an
  offline, deterministic approximation, so two similar shades can still be told
  apart by the hex beside the name. No brand is guessed and nothing is looked up
  over the network.
- **The saved file says which kind of assignment wrote it**, and the Output
  preview and the saved thumbnail are drawn from the rearranged palette the
  archive actually carries, so what you see is what the file does. Original
  colours still shows the file as it was read.
- **Bambu Studio's import dialog reads the file's filament list and may rebind it
  to your AMS.** The page says so rather than promising a physical slot.

## 2.3.2 — reserve prime-tower space by default

The converter starts each newly loaded model with "Leave room for the prime
tower" checked. Fill plate therefore reserves the space automatically; the
checkbox can still be cleared for a print that does not need it.

## 2.3.1 — the U1 export carries the source's print settings again

A regression fix for the homepage converter. It writes a Snapmaker Orca project
through the shared `web/shared/` modules now, and that path had lost the print
intent the original converter carried: supports painted onto the model survived,
but the project's own `enable_support`, support type and angle, and the compatible
shell and infill settings fell back to the bundled U1 baseline.

- **A Snapmaker Orca (U1) export carries the source's own compatible print settings
  again, and it says which ones.** The reviewed allowlist, the PrusaSlicer
  spellings and the enum values this Orca accepts are the ones the desktop tool
  (`u1convert.py`) and the original page converter already used, moved into
  `web/shared/printSettings.js`. A value Orca would warn about or refuse is skipped
  and the U1 profile's own value stays; nothing about the printer, the speeds, the
  temperatures or the filaments is copied.
- **Supports have their own control: From source, On, or Off.** "From source" reads
  the file the way the original converter did — PrusaSlicer's `support_material*`
  or Orca's `enable_support` / `support_type` / `support_threshold_angle` — and
  writes that decision into the project. Painted support enforcers are never left
  contradicting support off unnoticed: choosing Off writes support off and says
  that the model's painted enforcers then do nothing, and only "From source"
  enables support when a file says supports off but its geometry carries painted
  enforcers.
- **The page shows what it will do, and the file reports what it did.** The
  settings panel lists the values that will really be applied, or says that nothing
  is; the sentence after a save repeats it from the converter's own report.
- **Bambu Studio and the other targets are unchanged.** The printer-independent
  Bambu colour model keeps its own optional, default-off control, and the
  OrcaSlicer and PrusaSlicer exports say plainly that they carry no print settings.

## 2.0.0 — preview, three targets, and a plan from a real slice

The browser version is no longer behind. `web/` now carries a recolour page that
does what the local one does, using the *same* JavaScript modules (`web/shared/`),
and the two are kept in step by cross-language tests.

- **One shared browser toolkit, no framework and no CDN.** `web/shared/colour.js`
  (CIELAB/CIE94), `mix.js` + `mix_model.js` (the MIT FilamentMixer polynomial,
  generated from the Python model), `paint.js` (the painted-triangle bitstream),
  `targets.js`, `planner.js`, `project.js` (read, assess, rewrite a 3MF) and
  `preview.js` (a ~200-line WebGL renderer) are used by both applications.
- **Interactive original/result preview.** The selection is drawn in the colours
  the export would write, with orbit, pan, zoom and reset. Sub-divided facets are
  drawn in their dominant colour and that is said on the page; the exported
  attribute still keeps every leaf. Facets whose paint this tool will not rewrite
  are shown in a warning colour and counted.
- **Three real project targets.** Snapmaker Orca keeps the U1 profile and its
  native `mixed_filament_definitions` (physical arrays stay at four). Bambu Studio
  gets its own mixed-filament schema (`filament_is_mixed`,
  `filament_mixed_components`, `filament_mixed_sublayer_ratios`,
  `filament_multi_colour`). PrusaSlicer gets
  `Metadata/Prusa_Slicer_full_spectrum.json` (the palette) and an inlined model
  with `slic3rpe:mmu_segmentation` paint, no production-extension attributes and
  **no** `Metadata/Slic3r_PE.config`, so the project cannot override your own
  print preset. Bambu and Prusa exports are *portable colour projects*: the U1's
  printer, process and start/end G-code are dropped.

### 2.0.1 — review corrections (`VERSION` in `web/recolour.js`)

Astra's review found failures the first round of green tests did not cover. All
eight items are fixed:

- **Real-file export and preview.** The browser export handles inline (`hasMesh`)
  objects, so a Prusa or generic project no longer writes an empty `<components>`
  block; a missing transform is the identity; nested inline graphs resolve; member
  names cannot collide; and copied members' own references are rewritten.
- **Placement matrix.** `u1preview` transposed the rotation (a column mixed with a
  row); it now matches `u1convert.apply`, and both languages are checked against a
  rotation-*and*-translation fixture with hand-computed corners.
- **Preview buffers and camera.** Three colour floats per vertex (nine per facet),
  an explicit mode for the original view, the camera kept when only the colouring
  changes, and a zoom clamp scaled to the model instead of 0.2–6mm.
- **All-off recipes and empty selection.** Turning every blend off stays off and
  clears the review tick and the export; clearing every object disables the export
  instead of exporting the whole plate.
- **Planner accuracy.** Exact command tokens, unmodelled words refused, retract
  debt tracked, arcs and G92 handled, supports/infill/startup counted, layer
  markers coalesced, ZIP members size-checked before decompression.
- **Sliced-3MF member choice.** Both pages list the `.gcode` members inside a
  sliced 3MF and plan only the one chosen; the local page used to fail outright.
- **Palette provenance.** A portable Prusa project keeps its palette in
  `Metadata/Prusa_Slicer_full_spectrum.json`; both readers use it, refuse a project
  with no palette rather than reopening it white, refuse extruder ids that are not
  `1..N`, and report paint states the palette does not describe. PrusaSlicer
  multi-volume objects (triangle ranges, negative volumes) are refused rather than
  flattened.
- **QA that actually runs the real route.** `tests/web_qa.py` drives the real
  alien file online and checks the states above (it had been using a selector that
  no longer existed); `tests/targets_real_qa.py` reads each target's own palette
  source and reopens every archive it writes.

### 2.0.2 — export and analysis integrity (`VERSION` in `web/recolour.js`)

The second review pass (cases A–E of `FINAL_FIXES.md`), verified by two
independent root probes (`docs/agent-work/preview-targets-swaps/evidence/`):

- **Base colours follow the part.** An unpainted or state-0 facet prints in *its
  part's* filament, not in palette 1: both previews resolve it per part, and the
  assessment adds a base colour only where such geometry exists (a fully painted
  part no longer counts its unused base). Split-node leaves are aggregated too.
- **Selections and reachability.** Unticking everything is an error, never "all";
  a plate entry selects the build item its `instance_id` names (no copies from
  another plate); a component pointing at a missing mesh, and a mapping naming a
  filament the export does not write, are both refused before a download.
- **Control volumes are refused.** A negative volume, parameter modifier or
  support blocker would be solidified by this writer (`normal_part`), so the
  project is refused by both readers instead.
- **Prusa writer.** Correct `lastid` (no `<triangles>` off-by-one), both build
  items of a repeated object, no ghost metadata for inlined parts, and the item
  transform composes the part matrix with the plate offset.
- **Planner.** Per-tool retract debt consumed by paybacks (a moving payback is not
  a colour), a stationary purge still needs its reel, `G92 E` resets the
  coordinate only, whole-number tokens only (`E1oops` refused), hook-only layers
  found behind a real header, repeated start markers coalesced, and an `M600`
  followed by more printing refused.
- **ZIP.** Bounded compressed/per-member/total sizes with a streaming inflate
  limit, duplicate-name and checksum refusal.
- **State.** Upload epoch, review cleared on every semantic edit (reels, objects,
  plate, strategy, target, recipes), stale downloads cleared, and planner request
  epochs in both pages.

### 2.0.3 — final integration safeguards (`VERSION` in `web/recolour.js`)

### 2.2.0 — optional preview and real saved thumbnails

- **A saved project now carries a picture of itself.** Every download from the
  homepage converter and from the recolour page renders a fresh thumbnail from
  the *output* colours, the current assignment and the real transforms — never the
  source's own image, and never the file's old one.
- **It works whether or not you open the 3D view.** The picture is rasterised in
  the worker from the cached simplified surface and encoded to PNG there, with no
  canvas and no WebGL. On a machine with no WebGL the interactive preview says so
  and the saved thumbnail is still correct.
- **The camera cannot spoil it.** The thumbnail uses a fixed isometric view fitted
  to the model, so orbiting or panning the preview away cannot save a blank frame.
- **Packaged the way the importers read it.** Bambu Studio, OrcaSlicer and
  Snapmaker Orca projects get `Metadata/plate_1.png` (512) and
  `Metadata/plate_1_small.png` (128) with the standard package thumbnail
  relationship plus Bambu's `cover-thumbnail-middle`/`cover-thumbnail-small`, and
  the plate metadata names the file; PrusaSlicer gets `Metadata/thumbnail.png`
  (256) with the standard relationship. Every PNG is validated (signature and
  dimensions) before it is written, and a thumbnail that cannot be rendered fails
  the save rather than shipping a project without one.
- **Optional Show preview** on the homepage converter: Original and Output views,
  Reset view, orbit/pan/zoom, prepared only when you press the button, with the
  sub-divided-facet and "approximate surface, not toolpaths" notes.
- **A logical colour is still not a nozzle**: see 2.1.0 — the sharpened rule now
  also applies to the recolour page's Bambu export.

### 2.1.0 — portable conversion between dialects, with a simple repaint

- **One converter on the homepage.** The earlier single-object U1 upload, its
  four-slot limit and its inline script are gone; the page is now the N-colour
  converter, with the four supported dialects in the format chooser and the U1
  profile written only for the Snapmaker target.
- **Every source filament definition, the paint, the split-paint leaves, the
  default extruders and the geometry travel unchanged** — in any direction, with
  no four-slot veto and no colour substitution. A painted triangle or a part whose
  default extruder names a filament the palette does not describe is refused
  rather than replaced with filament 1.
- **A simple repaint table**: one labelled row per source colour with its own
  swatch and the destination it will be written as, an identity default, a
  simultaneous two-filament exchange and a reset. The chosen mapping is shown
  before download, and the swatch the page displays is the colour actually
  written.
- **Native Full Spectrum blends in the source are refused**, not flattened: the
  reader detects Bambu's `filament_is_mixed`/`filament_mixed_components`, the U1's
  enabled `mixed_filament_definitions` rows and PrusaSlicer's `virtual_extruders`,
  and conversion stops with a sentence explaining why. Tombstoned auto-pair rows
  are not mistakes and still convert.
- **Race-safe page state** (`web/shared/convertSession.js`): a new file terminates
  the old worker and rejects its replies, replies from a replaced file or a
  changed assignment are discarded, export is single-flight with a snapshot of
  file, plate, format and mapping, and any edit revokes the previous download.
- **Lightweight loading**: pure conversion asks the worker for metadata, the plate
  list and a triangle count only — no recolour mesh preparation, no per-facet
  state scan, no main-thread XML. A multi-plate project exposes a plate chooser
  instead of silently writing the first plate.
- **OrcaSlicer is a conversion target, not a blend target.** The new `orca`
  dialect writes Bambu-family paint with the application named `OrcaSlicer` (no
  invented build number); blend export to stock OrcaSlicer is refused, and the
  recolour page keeps its own proven three-target list.
- **A logical colour is not a nozzle.** A portable conversion to Bambu Studio or
  OrcaSlicer no longer writes a `nozzle_diameter` list sized to the filament
  palette (AMS slots are not nozzles), and the export refuses to claim one. The
  recolour exporters keep their own nozzle list.
- The recolour page is promoted with a button-style **Full Spectrum recolouring**
  link on the homepage, and links **back to the converter**.

### 2.0.4 — background worker, real simplification, accessible UI

- **Everything heavy runs in a same-origin module worker** (`recolour-worker.js`
  + `workerClient.js`): reading the ZIP, parsing, assessing, preparing the preview
  and writing the export. A new file gets a brand-new worker (the old one is
  terminated and its pending promises rejected), tokens are invalidated before any
  early return, and export is single-flight with a revision check.
- **The preview is a real reduced surface.** The worker now asks for the *whole*
  unsampled mesh as typed arrays and welds vertices onto a fitted grid
  (`simplify.js`), re-filling any edge the welding opens; a closed fixture stays
  closed (naked-edge test) and small fixtures are drawn exactly. The alien preview
  is 100,717 welded facets of 1,333,448 and reads as the model. Geometry is
  transferred once per selection and identified by id, so a stale reply cannot
  lose it.
- **Interaction costs**: Original/Result ~30 ms, a reel colour change ~30 ms (the
  assessment is cached per file+selection), the export ~6.6 s in the worker.
- **UI**: the drop zone is keyboard-operable, the status line is a polite live
  region with plain language, a "Choose another file" button appears while
  loading, elements have visible focus, the mapping table scrolls instead of
  overflowing on a phone, and the header says which of the three tasks this page
  is.

- **Sampled preview.** A capped preview now strides evenly across every triangle
  of the selection (one cursor across parts and instances) instead of keeping the
  first `cap`, so a big model shows its whole silhouette rather than one corner;
  both pages label it "sampled preview … the export is complete", and the export
  is unchanged.
- **Nested assemblies are refused** by the browser reader (assess, preview and
  export) with a sentence; a top-level assembly of leaf meshes still works.
- **Paint outside the palette is refused**: every source leaf must name a colour
  the file describes, and every remapped leaf must be within the written range.
- **Planner guards**: whole finite numbers only, `G92` accepts a tab, unknown
  commands/macros/mode lookalikes (`M820`, `G91.1`, `M1002 …`) are refused rather
  than skipped, passive commands are ignored on purpose, and `G90/G91` follow the
  declared `gcode_flavor` (Klipper independent E, Marlin resets E, undecided
  refuses at the next E word). `plan_text` no longer calls an included prime
  "ignored".
- **Prusa instructions** in both pages: open the export as a project with a
  four-extruder profile.
- **Reel-change planning from a real slice.** `u1gcode.py` was rebuilt (the
  earlier prototype double-counted layer markers): layers are coalesced, T0 tools,
  `M82`/`M83`, `G92`, retractions, arcs, supports/infill/wipe-tower deposition and
  startup extrusion are all handled, `M600`/pause sentinels are reported, and
  inches, volumetric extrusion and firmware retract are refused with a sentence.
  A layer needing more than four colours is reported as impossible to solve by
  boundary changes; otherwise the plan lists the initial load and every change,
  with the plan text and the evidence JSON downloadable.
- **Cross-language checks.** `python tests/export_js_fixtures.py` writes the Python
  answers as fixtures; `node web/tests/parity.test.mjs` fails if the browser
  modules disagree (131 checks), `node web/tests/project.test.mjs` exercises the
  browser reader/writer (27 checks), and `tests/test_js_exports.py` opens the
  archives the *browser* wrote with the Python readers.

## 1.3.0 — recolour onto your reels, with native Full Spectrum mixing

Still local only: `u1ui.py`, `u1ui.html`, `u1convert.py`, `u1project.py`,
`u1colour.py`, `u1paint.py`, and the new `u1mix.py` / `u1spectrum.py`. The
browser version in `web/` is unchanged and still reports 1.1.0.

- **The four loaded reels are the palette you recolour onto.** They are editable,
  remembered, and used as the destination of a direct print (when the selection
  fits four colours), a reviewed approximation, or the mixtures below. An
  imported source palette is never silently equated with what is in the machine.
- **A real mixture comparison, not a promise.** `u1mix.py` predicts every
  two-reel blend worth offering at 25/50/75 % with the MIT FilamentMixer
  polynomial (the same model Strata ships), compares it with the nearest single
  reel in CIELAB/CIE94, and offers a recipe **only** when it genuinely comes
  closer. Colours already matched exactly by a reel are never mixed, different
  materials are never blended, and a palette whose best match is still poor is
  answered with "load closer filament" rather than a mixture.
- **Native Full Spectrum export.** `u1spectrum.py` writes the four physical reels
  plus the recipes you tick as virtual filaments 5 onward:
  `mixed_filament_definitions` with the custom rows first and every unused
  automatic pair tombstoned (`d1/o1`, unique stable `u` ids), the
  `mixed_color_*` / `mixed_filament_*` settings, and every per-filament array
  extended to the new palette. Painted triangles are remapped to whichever id is
  closest, and the written archive is re-read and checked before it is published.
  The row grammar and the id rule come from the Snapmaker Orca 2.4.0 sources kept
  in `docs/agent-work/colour-strategy/references/`.
- **Bounded on purpose.** Twelve recipes (16 ids) is the writer's ceiling, because
  newer Prusa-format files encode higher ids with a different escape; a value
  above that is refused rather than rewritten. The project announces
  `Application = BambuStudio-2.3.5` and deliberately writes no
  `BambuStudio:MmPaintingVersion`, so the target build recognises the document.
- **The UI says what it does.** The candidate cards no longer say "not available
  yet": the Full Spectrum card shows the comparison table, each predicted recipe
  with its reels and swatch, a per-recipe tick, and a review tick that gates the
  export. Reel changes between layers are described as what the slicer decides,
  not as something this page guesses.

## 1.2.0 — local colour assessment

Local only: `u1ui.py`, `u1ui.html`, `u1convert.py` and the new modules below. The
browser version in `web/` is deliberately unchanged and still reports 1.1.0.

- **Multi-object and multi-plate files open instead of being refused.** A new
  project reader (`u1project.py`) reads the plate/object/component graph, the
  per-part colours in `Metadata/model_settings.config`, and the inner objects of
  shared mesh files, so a plate of twenty parts assembled from three meshes is
  understood rather than flattened. Choosing a plate and ticking objects drives
  the assessment, the colour mapping and the export; one plate at a time, and
  nothing from another plate can leak into the output. Repeated instances and
  path-less ("inline") components both resolve.
- **The palette in a file is a menu, not the colours a print uses.** The page and
  `--list-plates` report the source slots that are actually used by the selection,
  per object, with the painted-triangle counts that back it up.
- **Colour assessment with honest options.** A selection that fits four colours
  offers a direct print that keeps them; one that needs more offers separate
  prints per object group (objects are never split into parts) or an explicit
  approximation onto four editable, remembered "loaded reels" (white, black,
  green, orange PLA by default). Full Spectrum mixing and mid-print swaps are
  listed as candidates with no button, because neither is trustworthy yet. The
  nearest-colour suggestion is a CIELAB/CIE94 estimate with the original and the
  result shown side by side, and every colour can be overridden.
- **Sub-divided paint is remapped properly.** `u1paint.py` decodes and re-encodes
  the shared paint bitstream, including the split-node form used by brush painting,
  so a colour that has to move slot moves in every triangle it appears in. A value
  the codec cannot explain is copied through when nothing is renumbered and stops
  the export when a remap would have to look inside it. The format was checked
  against 671 sub-divided values from the user's own PrusaSlicer file: every one
  round-trips bit for bit.
- **A Prusa file's `extruder_colour` is preferred over its placeholder
  `filament_colour`**, so a five-colour model with eight identical
  `filament_colour` entries is counted as five colours, not eight (the existing
  behaviour, now also covered by a real-file test).
- **The export is verified against the source it came from.** `verify_export`
  re-reads the archive it just wrote, walks its own object graph and compares
  triangle counts and post-mapping paint totals with the source selection, checks
  that no Prusa attribute name survived and that no paint state points outside the
  four U1 slots. The log reports the result; the tests assert it.
- **The plate is normalised, not rebuilt.** Objects keep their relative
  arrangement; the whole selection is translated so it is centred on the U1 bed
  with its lowest point on Z=0. Orca's own slice of a converted plate reports the
  object's centre at the bed centre (135.5, 136 on a 270 mm bed).
- **Copies/fill-bed are refused for multi-object plates** with an explanation,
  rather than flattening the layout or dropping parts.

## 1.1.0

- Carry the source's print-intent settings instead of discarding them. Layer
  heights, shells, infill density *and pattern*, ironing, fuzzy skin, elephant
  foot, brim/raft and the painted-region knobs now come from the file, and
  PrusaSlicer's names for the same settings are mapped across so a Prusa project
  carries as much as a Bambu one. On the pumpkin that means `ironing_type = top`
  survives instead of becoming "no ironing".
  Machine and filament settings still come from the U1 profile — bed and filament
  temperatures, speeds, accelerations, retraction, purge and prime-tower numbers,
  toolchange g-code, and the bed geometry all describe the printer that wrote the
  file. The log says how many settings were carried, and a checkbox turns it off.
- Fix the plate layout running over the bed edge, which is what produces Orca's
  "Model too close to bed boundary" warning. The column and row counts were
  measured against the whole bed and then the block was required to fit *with* a
  margin, so a wide grid had no valid position, and the fallback centred it over
  the edge instead. The margin — the brim, plus 4 mm for the clearance spiral
  lifting needs — is now subtracted before counting, so the grid comes out a
  little smaller and stays inside. A 15-piece plate of ghosts now fits 45 copies
  with the brim edge ~27 mm from the boundary, rather than 52 hanging off it.
- Plates holding several copies of one model now convert, which covers MakerWorld
  downloads and plates someone arranged and saved. The first placement carries the
  scale and orientation and the layout is rebuilt from the copies/spacing controls.
  A plate of several *different* models still cannot be handled.
- The local UI page (`u1ui.py`) catches up with the browser version: same version
  badge, light/dark themes, full-size Save button and footer links. Its `.sub` line
  now also says what it does that the browser version cannot (your installed Orca
  profiles, and checking a plate by slicing it).
- Light and dark themes. The page follows your system setting until you use the
  toggle in the header, after which your choice is remembered.
- The file picker is reachable from the keyboard. It was `display: none`, which
  hid it from the tab order entirely; it is now visually hidden but still
  focusable, and there are visible focus rings throughout.
- Footer links: Product Kit, a contact address, the renamed GitHub repo, and two
  more 3D tools by the same author (Strata, Spool Studio).
- The output carries the source's preview image, written as both `Metadata/thumbnail.png`
  (what Windows and PrusaSlicer look for) and `Metadata/plate_1.png` (Bambu Studio and
  Orca), so the file shows a thumbnail rather than a generic icon.
- A full-size Save button replaces the small link that used to appear in the log.
- The `Supports: Off` option now says so when the model carries painted support
  enforcers, because that combination is the one Orca warns about.
- `og:` tags so a shared link gets a proper preview, a `<noscript>` notice, and
  roomier spacing on narrow screens.
- The log panel and button hover state now come from the theme variables, so
  nothing stays dark-on-dark in light mode.

## 1.0.0

First release.

- Converts Bambu Studio, OrcaSlicer and PrusaSlicer 3MF projects into Snapmaker U1
  (Snapmaker Orca) projects.
- Keeps multi-colour painting, support painting and the source's support decision
  intact. Orca reads only `paint_color` / `paint_supports`, while PrusaSlicer writes
  `slic3rpe:mmu_segmentation` / `slic3rpe:custom_supports` — without the rename,
  every painted triangle is silently dropped.
- Maps the source's extruders down to the U1's four slots, taking colours from the
  file's tool palette rather than its filament palette.
- Fills the plate with a prime-tower aware layout, reporting the geometric count and
  optionally checking the result by slicing.
- Two front ends over one implementation: `web/` runs entirely in the browser with no
  backend, and `u1convert.py` (CLI) plus `u1ui.py` (local UI) do the same offline.
- The web version's settings baseline is derived from
  [bl2u1](https://github.com/josuanbn/bl2u1), which is GPL-3.0 licensed — see
  "Attribution and licence" in the README.
