import styled from 'styled-components/native';
import { Slider } from '@miblanchard/react-native-slider';
import Colors from '../../constants/colors';
import { Text } from '../../components/typography';
import ScrollScreen from '../../components/scroll-screen';

// Centered content that scrolls when it does not fit (landscape)
const ContainerView = styled(ScrollScreen)`
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-around;
  padding: 10px;
`;

const ContainerFeedbackCard = styled.View`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
`;

const Title = styled(Text)`
  color: ${Colors.white};
  font-size: 21px;
  font-size: 21px;
  font-weight: 500;
  font-size: 21px;
  font-weight: 500;
  text-align: center;
  font-weight: 500;
`;

const Subtitle = styled(Text)`
  color: ${Colors.white};
  font-size: 16px;
  text-align: center;
`;

const ButtonContainer = styled.View`
  width: 100%;
`;

const QuitSessionButtonContainer = styled(ButtonContainer)`
  display: flex;
  align-items: flex-end;
`;

const StarsRatingContainer = styled.View`
  width: 80%;
  margin-top: 28px;
`;

const StarsRatingTextContainer = styled.View`
  width: 100%;
  flex-direction: row;
  justify-content: space-between;
  margin-bottom: 10%;
`;

const StarsRatingText = styled(Text)`
  color: ${Colors.white};
`;

const StarsRating = styled(Slider)`
`;

const ThumbContainer = styled.View`
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  width: 60px;
  right: 30px;
`;

const ThumbLabel = styled(Text)`
  fontSize: 30px;
  text-align: center;
  color: ${Colors.white};
`;

const ThumbAboveContainer = styled.View`
`;

const SliderContainer = styled.View`
  width: 100%;
`;

const ThumbStyle = {
  justifyContent: 'center',
  alignItems: 'center',
  height: '0%',
  backgroundColor: Colors.blue,
};

const TrackStyle = {
  backgroundColor: Colors.white,
  borderRadius: 5,
  height: 8,
};

const StarRatingComponent = ({ value, onValueChange }) => (
  <StarsRating
    minimumValue={1}
    maximumValue={10}
    value={value || 5}
    step={1}
    animateTransitions
    thumbImage={require('../../assets/application/star.png')}
    thumbStyle={ThumbStyle}
    trackStyle={TrackStyle}
    minimumTrackTintColor={Colors.blue}
    maximumTrackTintColor={Colors.white}
    renderAboveThumbComponent={
      () => (
        <ThumbContainer>
          <ThumbLabel>
            {value || 5}
          </ThumbLabel>
        </ThumbContainer>
      )
    }
    onValueChange={onValueChange}
  />
);

export default {
  ContainerView,
  ContainerFeedbackCard,
  Title,
  Subtitle,
  ButtonContainer,
  QuitSessionButtonContainer,
  StarsRatingContainer,
  StarsRatingTextContainer,
  StarsRatingText,
  StarsRating,
  ThumbLabel,
  ThumbAboveContainer,
  SliderContainer,
  ThumbStyle,
  TrackStyle,
  ThumbContainer,
  StarRatingComponent,
};
