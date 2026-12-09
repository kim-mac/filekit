# FileKit UI guidelines

## Layout and type

- Use a 4 px spacing scale. Use 4–8 px within controls, 8–12 px between related fields, and 16 px for card padding and gaps between cards.
- Keep Canvas or Preview and Files in the wider desktop column. Stack cards on small screens in the order Preview, Tools, Files, Export.
- Let file cards, including the Add file card, wrap to the next row. Use a single-line filename with ellipsis and expose the full name on the file button. Keep metadata and actions reachable at every width.
- Wrap file details as whole values in grid and list views. Keep each separator with the value that follows it. Truncate any value wider than the card with an ellipsis and expose the full value in a tooltip.
- Use Inter at 14 px for body text and controls, 12 px for helper text, and 16 px for card headings. Use 27–39 px for the workspace title. Set body line height to 1.5. Align values at the trailing edge of label–value pairs and use tabular figures for dimensions, counts, and percentages.
- Use the grayscale surface and text tokens in `app/globals.css`. Reserve red for errors. Check WCAG AA contrast in both color schemes.
- Keep the collapsed landing page within one desktop viewport at 1280×720 and larger common desktop sizes. Let the page scroll on narrow screens and when more room is needed.

## Accent

- The green accent tokens in `app/globals.css` apply to all pages and portaled controls in light and dark mode.
- Use `--accent` for primary fills, active text, selected borders, focus outlines, checkbox fills, slider ranges, and timeline markers. Use `--accent-hover` for hovered primary fills and `--accent-foreground` for text and icons on either fill.
- Use `--accent-subtle` for the selected file, active tool and category, and waveform range. Pair it with `--ink` for ordinary content or `--accent` for active labels. Keep unselected surfaces grayscale.
- Use the shared hover and pressed styles for box-like actions such as buttons, cards, tool list items, chips, file cards, menu items, and dropdown options. Use `--accent-subtle` for the fill or `--accent` for the edge. Filled primary buttons use `--accent-hover` with `--accent-foreground`. Touch uses the pressed state. Keyboard focus adds a solid two-pixel outline.
- On hover, change only the text color of inline links to `--accent`. Keep their underline where present.
- Keep the FileKit navbar wordmark visually unchanged on hover. Show its focus ring with `:focus-visible`.
- Keep checkboxes, radios, switches, and toggles free of hover boxes, outlines, and background tints. Use a pointer cursor and, if needed, a subtle change to the control itself. Reserve their green fill for the checked or on state.
- Mark destructive actions with `data-tone="danger"` or the destructive button variant to use the red interaction tokens. Disabled controls skip the interaction highlight. Unavailable controls that remain focusable for their tooltip keep a visible focus ring.
- Use the shared 120 ms color transition and honor `prefers-reduced-motion`.
- Check text against its immediate background at 4.5:1 or higher. Check focus indicators, selection borders, playback markers, and other control graphics against adjacent colors at 3:1 or higher. Verify both color schemes and visible hover and focus states.

## Shared workspace components

- Use `WorkspaceShell` for the workspace header, file picker, drag-and-drop target, and responsive card grid. Supply the category icon, title, subtitle, and intake handler.
- Use `WorkspaceCard` for the Canvas or Preview region and the Export region. Place the `PreviewToolbar` above the image or waveform. Use the footer for file facts or playback controls.
- Use equal vertical padding on each row of bordered settings groups, including between the last row and the bottom border.
- Use `FilesStrip` with a default grid or list view. The shared card provides the view switch and file ordering. Pass thumbnail content, metadata, and the category’s file action handlers.
- Use `WorkspaceTools` with the category registry and selected file’s edit session. At 1,366 px and wider with a fine pointer, size the tool column to its labels within a width limit and wrap long labels. At narrower widths the buttons wrap into a grid above the options. On desktop, the shared sidebar button and `[` shortcut collapse the list to icons with tooltips. Remember the preference for each category.
- Give focused editing controls priority over workspace shortcuts. While focus is in the Blur editor or its controls, the bracket keys adjust brush size.
- On desktop, place Export beside Files below the preview row. Size the Canvas or Preview to the available viewport height by default. Match the Tools card to it and keep the tool heading and primary action visible while options scroll inside the shared ScrollArea. The resize handle adjusts both cards together and saves the chosen height locally. On mobile, keep the stacked cards.
- On desktop, put the PDF and Video tool rail in the same row as the preview and right column. Keep Files underneath the preview row. Let long page lists scroll inside their cards, with space between scrollbar tracks and content.

## Controls and feedback

- Use the shared buttons, tabs, choice controls, progress bars, and notices. Use one filled primary action per panel and outline or ghost buttons for other actions. Give remove actions an explicit name and a distinct icon.
- Give tools that produce a separate download their own button, progress, and save-again link inside the tool panel. This applies to extracted audio and frames, GIF and WebP animations, and PDF pages saved as images. Use the Export card to download the main file with its applied edits.
- Give icon-only controls an accessible name and tooltip. Keep keyboard focus visible and restore it after inline editing or closing menus. Provide a keyboard equivalent for pointer actions. Use a minimum 44 px touch target and honor reduced motion.
- Keep the GitHub, privacy, and theme controls aligned at the same height. Apply a saved Light or Dark preference before paint and follow the device color scheme when System is selected.
- Keep tool tabs available before a file is added. Show the usual options and explain what makes them unavailable. Keep the info tips active, and make unavailable controls focusable when they carry a tooltip. Use a tooltip for button help and reserve info icons for settings.
- Show a dependent option only when its prerequisite choice is selected. Place it directly below the choice that reveals it. Apply this rule before a file is added too, and disable the options that are visible in that state.
- Use the shared Select for dropdowns. Give the trigger a chevron and the menu padding, rounded corners, and a shadow. Highlight the hovered or keyboard-focused option with `--accent-subtle` and mark the selected option with a checkmark. Let long labels wrap in the menu and expose the full text when the trigger truncates. Support arrow keys, type-ahead, and touch.
- Use an info notice for temporary context, a warning for output changes or device limits, and an error for a failed action. State what happened, what to expect, or what to try in plain language. Show progress for running work. Keep one notice per issue and offer dismissal when the information remains available elsewhere.
- Report model downloads with bytes, percentage, and an estimated time remaining. Show tile counts or named steps for processing and keep elapsed time out of the live announcement.
- Check 360, 768, 1024, 1280, and 1440 px in both themes. Include empty, loaded, busy, and error states when a layout or control changes.

## Option info tips

- Ship every new option with the shared info tip beside its label. For related choices like radio buttons or icon sizes, use one tip beside the group label and explain the significant choices within it.
- Write one or two short sentences in plain language. Explain what the option does, then tell the user when to change it or give a recommended setting. Define unfamiliar terms in everyday words. Keep the wording in the category’s `option-tips.ts` file.
- Use the small monochrome info icon with a visible focus outline and a 44 px touch target. Keep it separate from the control’s label so tapping it leaves the setting alone. Give it an accessible name such as “About Sample rate” and associate the explanation with the button through `aria-describedby`.
- Show the tip on mouse hover, keyboard focus, and touch tap. Let users move the pointer onto the explanation, dismiss it with Escape, and tap outside to close it. Position it above the surrounding interface so opening it leaves the controls in place.
