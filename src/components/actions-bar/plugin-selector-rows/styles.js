import styled from 'styled-components/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Colors from '../../../constants/colors';
import { Text } from '../../typography';

// The row has the look of the "Change audio output" row next to it.
const ContentRow = styled.View`
  display: flex;
  flex: 1;
  align-items: center;
  flex-direction: row;
  gap: 12px;
  min-height: 32px;
`;

const RowIcon = styled(MaterialCommunityIcons)`
  padding: 4px;
`;

const TextColumn = styled.View`
  flex: 1;
`;

const LabelLine = styled.View`
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

const Label = styled(Text)`
  flex-shrink: 1;
  font-size: 14px;
  color: ${Colors.white};
`;

const Choice = styled(Text)`
  font-size: 16px;
  font-weight: 500;
  color: ${Colors.white};
`;

// A badge is a short mark: it keeps its width, and the label beside it shrinks instead.
const Badge = styled.View`
  flex-shrink: 0;
  max-width: 40%;
  background-color: ${Colors.lightBlue};
  border-radius: 8px;
  padding: 0 6px;
`;

const BadgeText = styled(Text)`
  font-size: 12px;
  font-weight: 600;
  color: ${Colors.blueActionsBar};
`;

const EndSlot = styled.View`
  width: 32px;
  align-items: center;
  justify-content: center;
`;

export default {
  ContentRow,
  RowIcon,
  TextColumn,
  LabelLine,
  Label,
  Choice,
  Badge,
  BadgeText,
  EndSlot,
};
