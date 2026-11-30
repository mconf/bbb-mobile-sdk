import { MaterialCommunityIcons } from '@expo/vector-icons';
import { setProfile } from '../store/redux/slices/wide-app/modal';
import {
  PLUGIN_SELECTOR_PROFILE,
  canOpenList,
  createPluginActionsSheetState,
  listSlotStateFrom,
} from './actions-sheet';

export { PLUGIN_SELECTOR_PROFILE };

// Opens the option list of a plugin's selector item when canOpenList allows it, for a tap on
// its row (`byUser`) as for the plugin's openSelector. Returns whether it opened.
export const openPluginList = (instance, { pluginName, itemId }, { byUser = false } = {}) => {
  const allowed = canOpenList(listSlotStateFrom(instance.store.getState(), {
    active: instance.pluginActivation?.get().active ?? [],
    pluginName,
    disposed: instance.disposed,
    byUser,
  }));
  if (!allowed) return false;
  instance.store.dispatch(setProfile({
    profile: PLUGIN_SELECTOR_PROFILE,
    extraInfo: { pluginName, itemId },
  }));
  return true;
};

// The plugins' actions sheet items for one App instance (see actions-sheet.ts).
export const createAppActionsSheet = (instance, log) => createPluginActionsSheetState(log, {
  // glyphMap is a plain object: `in` would also accept names such as "constructor".
  hasIcon: (name) => Object.prototype.hasOwnProperty.call(MaterialCommunityIcons.glyphMap, name),
  openList: (target) => openPluginList(instance, target),
});

export default createAppActionsSheet;
