import { useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useAppInstance } from '../app-instance/context';
import { nextAnnouncements, useVisibleRows } from './actions-sheet';

// Screen readers hear a plugin row's new choice when its selected option changes while it
// is not pending (see nextAnnouncements). The sheet has usually closed by then. Mounted
// once per App, outside the sheets, which mount again on each screen.
const AppSelectorAnnouncer = () => {
  const { pluginActionsSheet, pluginActivation } = useAppInstance();
  const rows = useVisibleRows(pluginActionsSheet, pluginActivation);
  const settled = useRef(new Map());

  useEffect(() => {
    const step = nextAnnouncements(settled.current, rows);
    settled.current = step.settled;
    step.messages.forEach((message) => AccessibilityInfo.announceForAccessibility(message));
  }, [rows]);

  return null;
};

export default AppSelectorAnnouncer;
