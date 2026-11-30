import {
  memo, useCallback, useEffect, useRef,
} from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import { Modal } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import { useAppInstance } from '../../app-instance/context';
import { hide } from '../../store/redux/slices/wide-app/modal';
import Colors from '../../constants/colors';
import Styled from './styles';

// The list may take at most this share of the window's height; its options scroll.
const MAX_HEIGHT_SHARE = 0.7;
// How much of the option above the selected one stays in view.
const SCROLL_MARGIN = 8;

const markColor = (checked, disabled) => {
  if (disabled) return Colors.lightGray200;
  return checked ? Colors.blue : Colors.lightGray300;
};

// Memoized, so that a plugin's new items do not draw a long list again. Each call gives
// new option copies, so the fields are compared.
const sameOption = (a, b) => a.checked === b.checked
  && a.onPick === b.onPick
  && a.onSelectedLayout === b.onSelectedLayout
  && ['value', 'label', 'description', 'badge', 'accessibilityLabel', 'disabled']
    .every((field) => a.option[field] === b.option[field]);

const SelectorOption = memo(({
  option, checked, onPick, onSelectedLayout,
}) => {
  const disabled = option.disabled === true;
  return (
    <Styled.Option
      disabled={disabled}
      onPress={() => onPick(option.value)}
      onLayout={checked ? onSelectedLayout : undefined}
      accessibilityRole="radio"
      // The contract's default is the label. With no spoken label at all, screen readers
      // would read every child text, the radio mark's icon glyph included.
      accessibilityLabel={option.accessibilityLabel || option.label}
      accessibilityState={{ checked, disabled }}
    >
      <Styled.OptionContent>
        <MaterialCommunityIcons
          name={checked ? 'radiobox-marked' : 'radiobox-blank'}
          size={24}
          color={markColor(checked, disabled)}
        />
        <Styled.OptionText>
          <Styled.OptionLabelLine>
            <Styled.OptionLabel checked={checked} disabled={disabled}>
              {option.label}
            </Styled.OptionLabel>
            {option.badge ? (
              <Styled.Badge>
                <Styled.BadgeText numberOfLines={1}>{option.badge}</Styled.BadgeText>
              </Styled.Badge>
            ) : null}
          </Styled.OptionLabelLine>
          {option.description ? (
            <Styled.OptionDescription>{option.description}</Styled.OptionDescription>
          ) : null}
        </Styled.OptionText>
      </Styled.OptionContent>
    </Styled.Option>
  );
}, sameOption);

// The option list of a plugin's selector item, opened from its row or by the plugin. It
// draws the item as the plugin last sent it.
const PluginSelectorModal = () => {
  const { pluginActionsSheet } = useAppInstance();
  const dispatch = useDispatch();
  const modal = useSelector((state) => state.modal);
  const { pluginName = '', itemId = '' } = modal.extraInfo ?? {};
  const row = pluginActionsSheet.useRow(pluginName, itemId);
  const { height } = useWindowDimensions();
  const scrollRef = useRef(null);
  const scrolledFor = useRef(null);
  const closed = !row || row.item.pending === true;

  const rowKey = row?.key;

  useEffect(() => {
    if (closed) dispatch(hide());
  }, [closed]);

  const pick = useCallback((value) => {
    dispatch(hide());
    pluginActionsSheet.choose(pluginName, itemId, value);
  }, [pluginActionsSheet, pluginName, itemId]);

  // Brings the selected option into view once per opened list.
  const showSelected = useCallback((event) => {
    if (scrolledFor.current === rowKey) return;
    scrolledFor.current = rowKey;
    const y = Math.max(0, event.nativeEvent.layout.y - SCROLL_MARGIN);
    scrollRef.current?.scrollTo({ y, animated: false });
  }, [rowKey]);

  if (closed) return null;

  const { item, selected } = row;

  return (
    <Modal visible={modal.isShow} onDismiss={() => dispatch(hide())}>
      {/* Keyed by the row, so a list that replaces another starts at its own selection. */}
      <Styled.Container key={row.key} style={{ maxHeight: height * MAX_HEIGHT_SHARE }}>
        <Styled.Title accessibilityRole="header">{item.label}</Styled.Title>
        <ScrollView
          ref={scrollRef}
          style={{ flexGrow: 0, flexShrink: 1 }}
          accessibilityRole="radiogroup"
          accessibilityLabel={item.accessibilityLabel || item.label}
        >
          {item.options.map((option) => (
            <SelectorOption
              key={option.value}
              option={option}
              checked={option.value === selected?.value}
              onPick={pick}
              onSelectedLayout={showSelected}
            />
          ))}
        </ScrollView>
      </Styled.Container>
    </Modal>
  );
};

export default PluginSelectorModal;
