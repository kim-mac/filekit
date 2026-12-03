# FileKit UI guidelines

## Layout and type

- Use a 4 px spacing scale. Use 4–8 px within controls, 8–12 px between related fields, and 16 px for card padding and gaps between cards.
- Keep the preview and thumbnail strip in the wider desktop column. Stack cards on small screens. Keep the thumbnail strip horizontally scrollable and let important labels and filenames wrap.
- Use Inter at 14 px for body text and controls, 12 px for helper text, and 16 px for card headings. Use 27–39 px for the workspace title. Set body line height to 1.5. Align values at the trailing edge of label–value pairs and use tabular figures for dimensions, counts, and percentages.
- Use the grayscale surface and text tokens in `app/globals.css`. Reserve red for errors. Check WCAG AA contrast in both color schemes.

## Accent

- Opt in with `data-accent="green"` on the workspace and its shared navbar. Carry the attribute to portaled menus that use the theme. Audio uses it now.
- Use `--accent` for primary fills, active text, selected borders, focus outlines, checkbox fills, slider ranges, and timeline markers. Use `--accent-hover` for hovered primary fills and `--accent-foreground` for text and icons on either fill.
- Use `--accent-subtle` for the selected file, active tool and category, and waveform range. Pair it with `--ink` for ordinary content or `--accent` for active labels. Keep unselected surfaces grayscale.
- Check text against its immediate background at 4.5:1 or higher. Check focus indicators, selection borders, playback markers, and other control graphics against adjacent colors at 3:1 or higher. Verify both color schemes and visible hover and focus states.

## Controls and feedback

- Use the shared buttons, tabs, choice controls, progress bars, and notices. Use one filled primary action per panel and outline or ghost buttons for other actions. Give remove actions an explicit name and a distinct icon.
- Give icon-only controls an accessible name and tooltip. Keep keyboard focus visible and restore it after inline editing or closing menus. Provide a keyboard equivalent for pointer actions. Use a minimum 44 px touch target and honor reduced motion.
- Use an info notice for temporary context, a warning for output changes or device limits, and an error for a failed action. State what happened, what to expect, or what to try in plain language. Show progress for running work. Keep one notice per issue and offer dismissal when the information remains available elsewhere.
- Report model downloads with bytes, percentage, and an estimated time remaining. Show tile counts or named steps for processing and keep elapsed time out of the live announcement.
- Check 360, 768, 1024, 1280, and 1440 px in both themes. Include empty, loaded, busy, and error states when a layout or control changes.

## Option info tips

- Ship every new option with the shared info tip beside its label. For related choices like radio buttons or icon sizes, use one tip beside the group label and explain the significant choices within it.
- Write one or two short sentences in plain language. Explain what the option does, then tell the user when to change it or give a recommended setting. Define unfamiliar terms in everyday words. Keep the wording in the category’s `option-tips.ts` file.
- Use the small monochrome info icon with a visible focus outline and a 44 px touch target. Keep it separate from the control’s label so tapping it leaves the setting alone. Give it an accessible name such as “About Sample rate” and associate the explanation with the button through `aria-describedby`.
- Show the tip on mouse hover, keyboard focus, and touch tap. Let users move the pointer onto the explanation, dismiss it with Escape, and tap outside to close it. Position it above the surrounding interface so opening it leaves the controls in place.
