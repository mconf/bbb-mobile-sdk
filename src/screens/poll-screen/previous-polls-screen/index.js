import { useSubscription } from '@apollo/client';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import useCurrentUser from '../../../graphql/hooks/useCurrentUser';
import useDeviceLayout from '../../../hooks/use-device-layout';
import ScreenWrapper from '../../../components/screen-wrapper';
import PreviousPollCard from './poll-card';
import Styled from './styles';
import useCurrentPoll from '../../../graphql/hooks/useCurrentPoll';
import usePublishedPolls from '../../../graphql/hooks/usePublishedPolls';
import Queries from '../queries';
import PrimaryButton from '../../../components/buttons/primary-button';
import Colors from '../../../constants/colors';

const LANDSCAPE_COLUMN_MAX_WIDTH = 560;

const PreviousPollScreen = () => {
  const { t } = useTranslation();
  // Read at render time (useOrientation only updates on a rotation, so a
  // screen opened already in landscape would get the portrait layout)
  const { isLandscape } = useDeviceLayout();
  const orientation = isLandscape ? 'LANDSCAPE' : 'PORTRAIT';
  // Landscape: the poll cards sit in a centered column instead of stretching
  // edge to edge (the scroll area stays full width)
  const columnStyle = isLandscape
    ? { width: '100%', maxWidth: LANDSCAPE_COLUMN_MAX_WIDTH, alignSelf: 'center' }
    : null;
  const navigation = useNavigation();

  const { data: allPollsData } = useSubscription(Queries.ALL_POLLS_SUBSCRIPTION);
  const { data: currentUserData } = useCurrentUser();
  const { data: pollActiveData } = useCurrentPoll();
  const { data: publishedPollsData } = usePublishedPolls();

  const hasPublishedPolls = publishedPollsData?.poll?.length > 0;

  const allPolls = allPollsData?.poll;
  const hasCurrentPoll = pollActiveData?.poll?.length > 0;
  const isCurrentPollQuiz = Boolean(pollActiveData?.poll?.[0]?.quiz);
  const amIPresenter = currentUserData?.user_current[0]?.presenter;

  const renderCreatePollButtonView = () => {
    if (!amIPresenter) {
      return;
    }

    if (hasCurrentPoll) {
      return (
        <PrimaryButton
          onPress={() => {
            navigation.navigate('LivePollScreen');
          }}
          variant="tertiary"
          fullWidth={false}
          icon={<MaterialCommunityIcons name="poll" size={20} color={Colors.white} />}
        >
          {t(isCurrentPollQuiz
            ? 'mobileSdk.poll.viewCurrentQuiz'
            : 'mobileSdk.poll.viewCurrentPoll')}
        </PrimaryButton>
      );
    }

    return (
      <PrimaryButton
        onPress={() => {
          navigation.navigate('CreatePollScreen');
        }}
        disabled={!amIPresenter}
        variant="tertiary"
        fullWidth={false}
        icon={<MaterialCommunityIcons name="plus" size={20} color={Colors.white} />}
      >
        {t('mobileSdk.poll.createLabel')}
      </PrimaryButton>
    );
  };

  if (!hasPublishedPolls && !hasCurrentPoll) {
    return (
      <ScreenWrapper>
        <Styled.ContainerCentralizedView>
          <Styled.NoPollsImage
            source={require('../../../assets/application/service-off.png')}
            resizeMode="contain"
            style={{ width: 173, height: 130 }}
          />
          <Styled.NoPollsLabelTitle>
            {t('mobileSdk.poll.noPollsTitle')}
          </Styled.NoPollsLabelTitle>
          <Styled.NoPollsLabelSubtitle>
            {t('mobileSdk.poll.noPollsSubtitle')}
          </Styled.NoPollsLabelSubtitle>
          <Styled.ButtonContainer>
            {renderCreatePollButtonView()}
          </Styled.ButtonContainer>
        </Styled.ContainerCentralizedView>
      </ScreenWrapper>
    );
  }

  const renderMethod = () => {
    return (
      allPolls?.map(
        (pollObj) => (
          <PreviousPollCard
            pollObj={pollObj}
            key={pollObj.pollId}
            amIPresenter={amIPresenter}
          />
        )
      )
    );
  };

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        behavior="translate-with-padding"
      >
        <Styled.ContainerView orientation={orientation}>
          <Styled.ContainerPollScrollView>
            <Styled.ContainerViewPadding style={columnStyle}>
              <>
                {renderMethod()}
              </>
            </Styled.ContainerViewPadding>
          </Styled.ContainerPollScrollView>
          <Styled.ButtonFlyingContainer>
            {renderCreatePollButtonView()}
          </Styled.ButtonFlyingContainer>
        </Styled.ContainerView>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
};

export default PreviousPollScreen;
