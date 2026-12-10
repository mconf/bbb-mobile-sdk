import styled from 'styled-components/native';
import { Divider } from 'react-native-paper';
import Colors from '../../constants/colors';
import { Text } from '../../components/typography';

const Container = styled.View`
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: flex-start;
  padding: 20px 16px;
  background-color: ${Colors.blueBackgroundColor};

  ${({ compact }) => compact && `
    padding-top: 8px;
    padding-bottom: 8px;
  `}

  ${({ orientation }) =>
    orientation === 'LANDSCAPE' &&
    `
    flex-direction: row;
    justify-content: center;
  `}
`;

const TimerHeader = styled.View`
  flex-direction: row;
  align-items: center;
  padding: 12px;
`;

const TimerBody = styled.View`
  width: 100%;
  padding-top: 16px;
  align-items: center;
`;

const TimerText = styled(Text)`
  font-size: 18px;
  font-weight: 500;
  color: ${Colors.white};
  padding-left: 12px;
`;

const TimerValue = styled(Text)`
  font-size: 24px;
  font-weight: bold;
  color: ${Colors.lightGray400};
  align-self: center;
`;

const TimerPickerContainer = styled.View`
  display: flex;
  flex-direction: row;
  gap: 16px;
  justify-content: center;
`;

const TimerContainer = styled.View`
  display: flex;
  flex-direction: column;
`;

const Card = styled.View`
  width: 100%;
  background-color: ${Colors.white};
  min-height: 64px;
  border-radius: 12px;
  border: 4px ${Colors.white} solid;
  padding: 8px;
  flex-direction: row;
  align-items: center;
  margin-bottom: 12px;
  justify-content: center;
  gap: 24px;

  ${({ compact }) => compact && `
    max-width: 420px;
    padding: 4px;
    margin-bottom: 0px;
  `}
`;

const Block = styled.View`
  flex-direction: column;

  ${({ orientation }) =>
    orientation === 'LANDSCAPE' &&
    `
    width: 100%;
    max-height: 95%;
  `}
`;

const DividerTop = styled(Divider)`
  margin-left: 12px;
  margin-right: 12px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: ${Colors.white};
`;

const DividerTimer = styled(Divider)`
  margin-left: 33%;
  margin-right: 33%;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: ${Colors.lightGray300};
  margin-bottom: ${({ compact }) => (compact ? '8px' : '24px')};
`;

const ButtonWrapper = styled.View`
  flex: 1;
  margin-right: ${({ isLast }) => (isLast ? '0px' : '16px')};
`;

const ButtonContainer = styled.View`
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  margin-bottom: 24px;

  ${({ compact }) => compact && `
    max-width: 320px;
    align-self: center;
    margin-top: 12px;
    margin-bottom: 12px;
  `}
`;

const BottomButtonContainer = styled.View`
  width: 100%;
  flex-direction: column;
  align-items: center;
  margin-top: auto;
  margin-bottom: 16px;
  gap: 24px;
`;

// Phone landscape: card on the left, start/stop/reset on the right
const LandscapeRow = styled.View`
  flex: 1;
  flex-direction: row;
  gap: 24px;
`;

const LandscapeLeft = styled.ScrollView.attrs({
  contentContainerStyle: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})`
  flex: 1;
`;

const LandscapeRight = styled.View`
  width: 220px;
  justify-content: center;
  gap: 16px;
`;

export default {
  Container,
  TimerHeader,
  TimerContainer,
  TimerText,
  TimerValue,
  TimerBody,
  TimerPickerContainer,
  ButtonWrapper,
  Card,
  DividerTop,
  DividerTimer,
  ButtonContainer,
  BottomButtonContainer,
  Block,
  LandscapeRow,
  LandscapeLeft,
  LandscapeRight,
};
