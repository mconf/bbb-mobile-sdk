import { Button } from 'react-native-paper';
import styled from 'styled-components/native';
import Colors from '../../../constants/colors';
import Fonts from '../../../constants/fonts';
import { Text } from '../../typography';
import ModalScrollCard from '../scroll-card';

// Card that fits the screen (height cap + scroll, centered in landscape)
const Container = styled(ModalScrollCard)`
  display: flex;
  flex-direction: column;
  background-color: ${Colors.white};
  margin: 24px;
  padding: 24px;
  gap: 12px;
  border-radius: 12px;
`;

const TitleModal = styled(Text)`
  font-size: 18px;
  font-weight: 500;
  color: ${Colors.lightGray400};
  text-align: center;
`;

const TitleDesc = styled(Text)`
  font-size: 16px;
  font-weight: 400;
  color: ${Colors.lightGray300};
  text-align: center;
`;

const RoomName = styled(Text)`
  font-size: 16px;
  font-weight: 600;
  color: ${Colors.lightGray300};
`;

const ButtonCreate = styled(Button)`
`;

const OkButton = ({
  onPress, children
}) => {
  return (
    <ButtonCreate
      mode="contained"
      onPress={onPress}
      buttonColor={Colors.orange}
      textColor={Colors.white}
      labelStyle={{
        fontSize: 18,
        fontFamily: Fonts.medium,
      }}
    >
      {children}
    </ButtonCreate>
  );
};

const AnimationContainer = styled.View`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  transform: scale(1.5);
`;

export default {
  Container,
  TitleModal,
  TitleDesc,
  OkButton,
  RoomName,
  AnimationContainer
};
