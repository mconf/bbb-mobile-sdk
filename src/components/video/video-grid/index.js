import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { FlatList, useWindowDimensions } from 'react-native';
import { useSelector } from 'react-redux';
import useCurrentUser from '../../../graphql/hooks/useCurrentUser';
import useUserList from '../../../graphql/hooks/useUserList';
import useDeviceLayout from '../../../hooks/use-device-layout';
import LayoutConstants from '../../../constants/layout';
import Styled from './styles';

// Phone landscape: width of the users column on the right
const LANDSCAPE_LIST_SHARE = 0.3;
const LANDSCAPE_LIST_MIN_WIDTH = 160;
const LANDSCAPE_LIST_MAX_WIDTH = 260;
const TILE_ASPECT_RATIO = 4 / 3;
const TILE_GAP = 4;

const GridView = () => {
  // Read at render time, not module load: on a cold start the window can still
  // report a pre-layout height, and every box below is hard sized from it.
  const { height } = useWindowDimensions();
  const gridHeight = parseInt(height, 10) - 90;
  const isPresentationOpen = useSelector((state) => state.layout.isPresentationOpen);
  const { data: userData } = useUserList();
  const { data: currentUserData } = useCurrentUser();
  const videoUsersCopy = userData?.user.filter(() => true);
  const [numOfColumns, setNumOfColumns] = useState(1);
  const currentUserId = currentUserData?.user_current[0].userId;
  const { isPhoneLandscape } = useDeviceLayout();
  // Measured content area of the landscape layout (below the top indicator bar,
  // minus the space reserved for the collapsed actions bar)
  const [landscapeArea, setLandscapeArea] = useState({ width: 0, height: 0 });

  const removeCurrentUserFromVideoUsers = () => {
    return videoUsersCopy?.filter((user) => user.userId !== currentUserId);
  };

  useFocusEffect(
    useCallback(() => {
      removeCurrentUserFromVideoUsers();
    }, [videoUsersCopy, currentUserId])
  );

  useFocusEffect(
    useCallback(() => {
      setNumOfColumns(userData?.user.length > 2 ? 2 : 1);
    }, [userData])
  );

  const renderTile = (vuItem) => {
    const {
      cameras,
      userId,
      avatar,
      color,
      name,
      local,
      visible,
      role,
      emoji,
      raiseHand
    } = vuItem;

    // TODO: MULTIPLE CAMERAS
    const cameraId = cameras ? cameras[0] : null;

    return (
      <Styled.VideoListItem
        cameraId={cameraId?.streamId || null}
        userId={userId}
        userAvatar={avatar}
        userColor={color}
        userName={name}
        local={local}
        visible={visible}
        isGrid
        usersCount={videoUsersCopy.length}
        userRole={role}
        userEmoji={emoji}
        raiseHand={raiseHand}
      />
    );
  };

  const renderItem = ({ item }) => (
    <Styled.Item
      usersCount={videoUsersCopy.length}
      dimensionHeight={gridHeight}
      isPresentationOpen={isPresentationOpen}
    >
      {renderTile(item)}
    </Styled.Item>
  );

  // Phone in landscape: presentation on the left (centered, 16:9) and the users
  // in a vertical, scrollable column on the right, first user on top.
  if (isPhoneLandscape) {
    const { width: availWidth, height: availHeight } = landscapeArea;
    const bottomInset = LayoutConstants.ACTIONS_BAR_LANDSCAPE_HEIGHT;
    // Always a single column. Presentation minimized: the column is centered and
    // each tile is as big as fits above the collapsed actions bar.
    const listWidth = isPresentationOpen
      ? Math.min(
        Math.max(availWidth * LANDSCAPE_LIST_SHARE, LANDSCAPE_LIST_MIN_WIDTH),
        LANDSCAPE_LIST_MAX_WIDTH,
      )
      : Math.min(availWidth, Math.max(availHeight - bottomInset, 0) * TILE_ASPECT_RATIO);
    const tileWidth = listWidth;
    const tileHeight = tileWidth / TILE_ASPECT_RATIO;

    const onLandscapeLayout = ({ nativeEvent: { layout } }) => {
      const width = Math.round(layout.width);
      const layoutHeight = Math.round(layout.height);
      if (width !== landscapeArea.width || layoutHeight !== landscapeArea.height) {
        setLandscapeArea({ width, height: layoutHeight });
      }
    };

    return (
      <Styled.LandscapeContainer
        onLayout={onLandscapeLayout}
        isPresentationOpen={isPresentationOpen}
      >
        {availHeight > 0 && (
          <>
            {/* Fills everything left of the tiles column (the actions bar overlays it
                when shown, as in portrait; the slide keeps its aspect ratio). Hidden,
                not unmounted, when minimized (same as portrait). */}
            <Styled.LandscapePresentationArea
              isPresentationOpen={isPresentationOpen}
            >
              <Styled.LandscapePresentation>
                <Styled.ContentArea />
              </Styled.LandscapePresentation>
            </Styled.LandscapePresentationArea>
            <FlatList
              data={videoUsersCopy}
              showsVerticalScrollIndicator={false}
              style={{ width: listWidth, flexGrow: 0 }}
              // Last tiles can scroll above the collapsed actions bar
              contentContainerStyle={{ gap: TILE_GAP, paddingBottom: bottomInset }}
              keyExtractor={(item) => item.userId}
              renderItem={({ item }) => (
                <Styled.LandscapeTile tileWidth={tileWidth} tileHeight={tileHeight}>
                  {renderTile(item)}
                </Styled.LandscapeTile>
              )}
              initialNumToRender={4}
            />
          </>
        )}
      </Styled.LandscapeContainer>
    );
  }

  return (
    <>
      <Styled.ContainerViewItem
        isPresentationOpen={isPresentationOpen}
        dimensionHeight={gridHeight}
      >
        <Styled.ContentArea />
      </Styled.ContainerViewItem>
      <FlatList
        data={videoUsersCopy}
        style={Styled.styles.container}
        renderItem={renderItem}
        numColumns={numOfColumns}
        initialNumToRender={2}
        key={numOfColumns}
        disableIntervalMomentum
      />
    </>
  );
};

export default GridView;
