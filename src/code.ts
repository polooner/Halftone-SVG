figma.showUI(__html__, { width: 340, height: 620, themeColors: true });

let selectedNode: SceneNode | null = null;

async function exportSelection(scale: number) {
  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    figma.ui.postMessage({ type: 'error', message: 'Select a layer first.' });
    return;
  }

  selectedNode = selection[0];

  // Clamp effective resolution to 2048px on longest side
  const maxDim = Math.max(selectedNode.width, selectedNode.height);
  const clampedScale = Math.min(scale, 2048 / maxDim);

  const bytes = await selectedNode.exportAsync({
    format: 'PNG',
    constraint: { type: 'SCALE', value: clampedScale },
  });

  figma.ui.postMessage({
    type: 'image-data',
    bytes,
    nodeWidth: selectedNode.width,
    nodeHeight: selectedNode.height,
    scale: clampedScale,
  });
}

// Listen for selection changes
figma.on('selectionchange', () => {
  const selection = figma.currentPage.selection;
  if (selection.length > 0) {
    figma.ui.postMessage({
      type: 'selection-changed',
      name: selection[0].name,
      width: selection[0].width,
      height: selection[0].height,
    });
  } else {
    figma.ui.postMessage({ type: 'selection-cleared' });
  }
});

// Handle messages from UI
figma.ui.onmessage = async (msg: { type: string; [key: string]: any }) => {
  switch (msg.type) {
    case 'export-selection': {
      await exportSelection(msg.scale ?? 1);
      break;
    }

    case 'apply-svg': {
      if (!selectedNode) {
        figma.ui.postMessage({ type: 'error', message: 'No selection to place SVG next to.' });
        return;
      }

      try {
        const frame = figma.createNodeFromSvg(msg.svg);
        frame.name = `${selectedNode.name} — halftone`;

        // Position to the right of the original
        frame.x = selectedNode.x + selectedNode.width + 50;
        frame.y = selectedNode.y;

        // Resize to match original node dimensions
        frame.resize(selectedNode.width, selectedNode.height);

        figma.currentPage.selection = [frame];
        figma.viewport.scrollAndZoomIntoView([selectedNode, frame]);

        figma.ui.postMessage({ type: 'apply-success' });
      } catch (err: any) {
        figma.ui.postMessage({ type: 'error', message: `Failed to create SVG: ${err.message}` });
      }
      break;
    }

    case 'close': {
      figma.closePlugin();
      break;
    }
  }
};

// Send initial selection state
const initialSelection = figma.currentPage.selection;
if (initialSelection.length > 0) {
  figma.ui.postMessage({
    type: 'selection-changed',
    name: initialSelection[0].name,
    width: initialSelection[0].width,
    height: initialSelection[0].height,
  });
}
