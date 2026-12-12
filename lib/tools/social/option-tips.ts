import type { OptionTipText } from '../../../components/ui/option-tip';

export const socialOptionTips = {
  platform: ['Platform', 'Choose where you plan to post. The available image sizes and guides change with the platform.'],
  mode: ['Mode', 'Fill covers the whole frame and lets you drag to reposition the crop. Use Fit + background to keep the entire image visible.'],
  background: ['Background', 'Use a blurred copy of your image to fill empty space, or choose a solid color for a clean border.'],
  color: ['Background color', 'Pick the color that fills the empty space around the image.'],
  safeZone: ['Safe-zone overlay', 'Show parts of the image a platform may crop or cover. Use the guides to position important details before export.'],
  batch: ['Apply to all', 'Copy this preset and framing to every image in the Files row. Export a ZIP to save them together.'],
  grid: ['Grid layout', 'Choose how many rows of three posts to make. The numbered preview shows which tile to post first.'],
  tile: ['Tile size', 'Use Portrait for taller posts, or Square for a 1:1 layout.'],
  slide: ['Slide size', 'Use Portrait for taller slides, or Square to make each slide 1:1.'],
  count: ['Slides', 'Auto estimates the slide count from the image shape. Choose a number from 2 to 10 for a fixed count.'],
  cardSize: ['Output size', 'Choose the wide X post, portrait, or square canvas for your card.'],
  cardBackground: ['Background', 'Choose a solid color, a gradient, a blurred copy of the screenshot, or an image from your device.'],
  gradient: ['Gradient', 'Pick a set of colors for the card background.'],
  custom: ['Background image', 'Choose an image saved on your device to fill the card background.'],
  padding: ['Padding', 'Add space between the screenshot and the edge of the card. Increase it to show more of the background.'],
  radius: ['Corner radius', 'Round the screenshot corners. Set it to zero for square corners.'],
  shadow: ['Shadow', 'Add a shadow to lift the screenshot off its background. Turn it off for a flat look.'],
} as const satisfies Record<string, OptionTipText>;
