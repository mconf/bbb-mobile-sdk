import styled from 'styled-components/native';
import { TouchableRipple } from 'react-native-paper';
import Colors from '../../constants/colors';
import { Text } from '../typography';

// The card and title look like those of the audio-output list.
const Container = styled.View`
  display: flex;
  flex-direction: column;
  background-color: ${Colors.white};
  margin: 24px;
  padding: 24px 12px;
  gap: 12px;
  border-radius: 12px;
`;

const Title = styled(Text)`
  font-size: 18px;
  font-weight: 500;
  color: ${Colors.lightGray400};
  padding: 0 12px;
`;

const Option = styled(TouchableRipple)`
  border-radius: 8px;
  padding: 12px;
  min-height: 48px;
  justify-content: center;
`;

const OptionContent = styled.View`
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 12px;
`;

const OptionText = styled.View`
  flex: 1;
`;

const OptionLabelLine = styled.View`
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

const OptionLabel = styled(Text)`
  flex-shrink: 1;
  font-size: 16px;
  font-weight: ${({ checked }) => (checked ? 600 : 400)};
  color: ${({ disabled }) => (disabled ? Colors.lightGray300 : Colors.lightGray400)};
`;

const OptionDescription = styled(Text)`
  font-size: 14px;
  color: ${Colors.lightGray300};
`;

// As the row's Badge (actions-bar/plugin-selector-rows/styles.js).
const Badge = styled.View`
  flex-shrink: 0;
  max-width: 40%;
  background-color: ${Colors.blueGray};
  border-radius: 8px;
  padding: 0 6px;
`;

const BadgeText = styled(Text)`
  font-size: 12px;
  font-weight: 600;
  color: ${Colors.white};
`;

export default {
  Container,
  Title,
  Option,
  OptionContent,
  OptionText,
  OptionLabelLine,
  OptionLabel,
  OptionDescription,
  Badge,
  BadgeText,
};
