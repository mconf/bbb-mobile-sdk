import type { MockHostController } from '../../src/testing/index.js';
import type { HostHarness } from './suite.js';

// The harness members for the actions sheet, on the mock host, which keeps the items and
// the opened selectors in its controller. It has no actions sheet to open.
export const mockActionsSheetMembers = (controller: MockHostController): Pick<
  HostHarness, 'actionsSheetItems' | 'openedSelectors' | 'logCount'
> => ({
  actionsSheetItems: () => controller.actionsSheetItems,
  openedSelectors: () => controller.openedSelectors,
  logCount: () => controller.logs.length,
});
