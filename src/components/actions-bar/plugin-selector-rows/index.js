import { useCallback } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { I18nManager } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useAppInstance } from '../../../app-instance/context';
import { spokenLabelOf, useVisibleRows } from '../../../plugins/actions-sheet';
import { openPluginList } from '../../../plugins/app-actions-sheet';
import Colors from '../../../constants/colors';
import AudioRowStyled from '../audio-device-selector-control/styles';
import Styled from './styles';

const PluginSelectorRow = ({ row, pendingText, onOpen }) => {
  const { item, icon, selected } = row;
  const pending = item.pending === true;
  const choice = pending ? (item.pendingLabel || pendingText) : selected?.label;

  return (
    <AudioRowStyled.ContainerPressable
      rippleColor="rgba(0, 0, 0, .32)"
      disabled={pending}
      onPress={() => onOpen(row)}
      accessibilityRole="button"
      accessibilityLabel={spokenLabelOf(row, pendingText)}
      accessibilityState={{ disabled: pending, busy: pending }}
    >
      <Styled.ContentRow>
        {icon && <Styled.RowIcon name={icon} size={24} color={Colors.white} />}
        <Styled.TextColumn>
          <Styled.LabelLine>
            <Styled.Label numberOfLines={1}>{item.label}</Styled.Label>
            {item.badge ? (
              <Styled.Badge>
                <Styled.BadgeText numberOfLines={1}>{item.badge}</Styled.BadgeText>
              </Styled.Badge>
            ) : null}
          </Styled.LabelLine>
          {choice ? <Styled.Choice numberOfLines={1}>{choice}</Styled.Choice> : null}
        </Styled.TextColumn>
        <Styled.EndSlot>
          {pending
            ? <ActivityIndicator size={20} color={Colors.white} />
            : (
              <MaterialCommunityIcons
                name={I18nManager.isRTL ? 'chevron-left' : 'chevron-right'}
                size={24}
                color={Colors.white}
              />
            )}
        </Styled.EndSlot>
      </Styled.ContentRow>
    </AudioRowStyled.ContainerPressable>
  );
};

// The selector rows of the active plugins, drawn by the app from each plugin's items.
// `onOpenList` closes the sheet.
const PluginSelectorRows = ({ onOpenList }) => {
  const instance = useAppInstance();
  const rows = useVisibleRows(instance.pluginActionsSheet, instance.pluginActivation);
  const { t } = useTranslation();
  const pendingText = t('mobileSdk.actionsBar.pluginSelector.pending');

  // The drawer can expand the sheet while a modal shows. A tap then only closes the sheet,
  // so the modal shows again: replacing a poll or an invite would lose it.
  const open = useCallback((row) => {
    onOpenList();
    openPluginList(instance, { pluginName: row.pluginName, itemId: row.item.id }, { byUser: true });
  }, [instance, onOpenList]);

  return rows.map((row) => (
    <PluginSelectorRow key={row.key} row={row} pendingText={pendingText} onOpen={open} />
  ));
};

export default PluginSelectorRows;
