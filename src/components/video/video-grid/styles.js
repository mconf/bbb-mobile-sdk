import styled from 'styled-components/native';
import { StyleSheet } from 'react-native';
import VideoContainer from '../video-container';
import contentArea from '../../content-area';
import Colors from '../../../constants/colors';
import { Text } from '../../typography';

const VideoListItem = styled(VideoContainer)`
  width: 100%;
  height: 100%;
`;

const ContentArea = styled(contentArea)`
`;

const Item = styled.View`
  display: flex;
  background-color: #d0c4cb;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;

  ${({ dimensionHeight, isPresentationOpen }) => dimensionHeight // 1 user
  && isPresentationOpen
  && `
    height: ${parseInt((dimensionHeight * 2) / 3, 10)}px;
  `}

  ${({ dimensionHeight, usersCount, isPresentationOpen }) => dimensionHeight // 2 user
  && isPresentationOpen
  && usersCount === 2
  && `
    height: ${parseInt((dimensionHeight) / 3, 10)}px;
  `}


  ${({ usersCount, dimensionHeight, isPresentationOpen }) => usersCount % 2 === 0
  && isPresentationOpen
  && usersCount > 2
  && `
      width: 50%;
      height: ${parseInt((dimensionHeight) / 3, 10)}px;
  `}

  ${({ usersCount, dimensionHeight, isPresentationOpen }) => usersCount % 2 === 1
  && isPresentationOpen
  && usersCount > 2
  && `
      width: 50%;
      flex-grow: 1;
      flex-shrink: 1;
      flex-basis: 0;
      height: ${parseInt((dimensionHeight) / 3, 10)}px;
  `}

  ${({ dimensionHeight, isPresentationOpen }) => dimensionHeight // 1 user
  && !isPresentationOpen
  && `
    height: ${parseInt((dimensionHeight * 3) / 3, 10)}px;
  `}

  ${({ dimensionHeight, usersCount, isPresentationOpen }) => dimensionHeight // 2 user
  && !isPresentationOpen
  && usersCount === 2
  && `
    height: ${parseInt((dimensionHeight * 1.5) / 3, 10)}px;
  `}


  ${({ usersCount, dimensionHeight, isPresentationOpen }) => usersCount % 2 === 0
  && !isPresentationOpen
  && usersCount > 2
  && `
      width: 50%;
      height: ${parseInt((dimensionHeight * 1.5) / 3, 10)}px;
  `}

  ${({ usersCount, dimensionHeight, isPresentationOpen }) => usersCount % 2 === 1
  && !isPresentationOpen
  && usersCount > 2
  && `
      width: 50%;
      flex-grow: 1;
      flex-shrink: 1;
      flex-basis: 0;
      height: ${parseInt((dimensionHeight * 1.5) / 3, 10)}px;
  `}

  ${({ usersCount, dimensionHeight, isPresentationOpen }) => usersCount % 2 === 0
  && !isPresentationOpen
  && usersCount > 4
  && `
      width: 50%;
      height: ${parseInt((dimensionHeight * 1) / 3, 10)}px;
  `}

  ${({ usersCount, dimensionHeight, isPresentationOpen }) => usersCount % 2 === 1
  && !isPresentationOpen
  && usersCount > 4
  && `
      width: 50%;
      flex-grow: 1;
      flex-shrink: 1;
      flex-basis: 0;
      height: ${parseInt((dimensionHeight * 1) / 3, 10)}px;
  `}

`;

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
});

// Phone landscape: presentation on the left, vertical column of tiles on the right
const LandscapeContainer = styled.View`
  flex: 1;
  width: 100%;
  flex-direction: row;
  justify-content: space-between;
  gap: 4px;

  ${({ isPresentationOpen }) => !isPresentationOpen
  && `
    justify-content: center;
  `}
`;

// Area left of the tiles column
const LandscapePresentationArea = styled.View`
  flex: 1;
  align-items: center;
  justify-content: center;

  ${({ isPresentationOpen }) => !isPresentationOpen
  && `
    display: none;
  `}
`;

const LandscapePresentation = styled.View`
  flex: 1;
  align-self: stretch;
  align-items: center;
  justify-content: center;
  background-color: #d0c4cb;
`;

// Presentation minimized: full-width row, its tiles share the width equally
const LandscapeGridRow = styled.View`
  flex-direction: row;
  justify-content: center;
  gap: 4px;
  width: 100%;
  ${({ rowHeight }) => `height: ${parseInt(rowHeight, 10)}px;`}
`;

// Shares the row width, or a fixed width (tiles of an unfilled extra row)
const LandscapeGridTile = styled.View`
  background-color: #d0c4cb;
  align-items: center;
  justify-content: center;
  ${({ tileWidth }) => (tileWidth
    ? `width: ${parseInt(tileWidth, 10)}px;`
    : 'flex: 1;')}
`;

const LandscapeTile = styled.View`
  background-color: #d0c4cb;
  align-items: center;
  justify-content: center;
  ${({ tileWidth, tileHeight }) => `
    width: ${parseInt(tileWidth, 10)}px;
    height: ${parseInt(tileHeight, 10)}px;
  `}
`;

const ContainerViewItem = styled.View`
  display: flex;
  background-color: #d0c4cb;
  align-items: center;
  justify-content: center;
  width: 100%;

  ${({ isPresentationOpen }) => !isPresentationOpen
  && `
      display: none;
  `}

  ${({ dimensionHeight }) => dimensionHeight
  && `
    height: ${parseInt(dimensionHeight / 3, 10)}px;
  `}
`;

const SessionAloneTitle = styled(Text)`
  color: white;
  font-weight: 600;
  font-size: 24px;
  text-align: center;
`;

const SessionAloneDesc = styled(Text)`
  color: white;
  font-weight: 400;
  font-size: 18px;
  text-align: center;
`;

const ContainerSessionAlone = styled.View`
  display: flex;
  width: 100%;
  padding-top: 50px;

  ${({ dimensionHeight }) => dimensionHeight
  && `
    height: ${parseInt((dimensionHeight), 10)}px;
  `}
`;

const ContainerTextSessionAlone = styled.View`
  width: 100%;
  flex: 1;
  align-items: center;
  gap: 16px;
  padding: 16px;
  ${({ isPresentationOpen }) => !isPresentationOpen
  && `
    justify-content: center;
  `}
`;

const NoPollsImage = styled.Image``;

const NoPollsLabelTitle = styled(Text)`
  color: ${Colors.white};
  font-size: 21px;
  text-align: center;
  font-weight: 500;
`;

const NoPollsLabelSubtitle = styled(Text)`
  color: ${Colors.white};
  font-size: 16px;
  text-align: center;
`;

const RenderSessionAlone = ({
  sessionAloneTitle, sessionAloneDesc, isPresentationOpen
}) => {
  return (
    <ContainerTextSessionAlone isPresentationOpen={isPresentationOpen}>
      <NoPollsImage
        source={require('../../../assets/application/service-off.png')}
        resizeMode="contain"
        style={{ width: 173, height: 130 }}
      />
      <NoPollsLabelTitle>
        {sessionAloneTitle}
      </NoPollsLabelTitle>
      <NoPollsLabelSubtitle>
        {sessionAloneDesc}
      </NoPollsLabelSubtitle>
    </ContainerTextSessionAlone>
  );
};

export default {
  VideoListItem,
  ContentArea,
  styles,
  Item,
  ContainerViewItem,
  LandscapeContainer,
  LandscapePresentationArea,
  LandscapePresentation,
  LandscapeTile,
  LandscapeGridRow,
  LandscapeGridTile,
  SessionAloneTitle,
  RenderSessionAlone,
  ContainerSessionAlone,
  SessionAloneDesc
};
