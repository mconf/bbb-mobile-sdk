import styled from 'styled-components/native';
import Colors from '../../../../constants/colors';
import textInput from '../../../../components/text-input';
import ModalScrollCard from '../../../../components/modal/scroll-card';
import { Text } from '../../../../components/typography';

const Container = styled.Pressable`
  display: flex;
  flex-direction: column;
`;

// Card that fits the screen (height cap + scroll, centered in landscape)
const InsideContainer = styled(ModalScrollCard)`
  transform: scale(0.9);
  background-color: ${Colors.white};
  border-radius: 12px;
  padding: 24px;
`;

const SecretLabel = styled(Text)`
  font-weight: 500;
  font-size: 12px;
  text-align: center;
  font-style: italic;
`;

const Title = styled(Text)`
  font-size: 20px;
  font-weight: 500;
  text-align: center;
  color: ${Colors.lightGray400};
`;

const ButtonsContainer = styled.View`
`;

const TextInput = styled(textInput)``;

export default {
  Container,
  InsideContainer,
  SecretLabel,
  TextInput,
  Title,
  ButtonsContainer
};
