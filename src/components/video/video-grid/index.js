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
// Phone landscape, presentation minimized: grid that fills the screen
const LANDSCAPE_GRID_MAX_PER_ROW = 4;
// Rows on screen at once; any further row is below the fold (scroll down)
const LANDSCAPE_GRID_MAX_VISIBLE_ROWS = 2;

// Splits the users into rows that each span the full width:
// 1 | 2 | 3 | 2+2 | 3+2 | 3+3 | 4+3 | 4+4 (balanced, extra user on top), then
// 4+4+1 | 4+4+2 | ... | 4+4+4 | 4+4+4+1 ... (new rows fill up to 4 before the
// next one starts).
const getLandscapeGridRows = (users) => {
  const count = users.length;
  if (count === 0) return [];
  if (count <= 3) return [users];
  if (count <= LANDSCAPE_GRID_MAX_PER_ROW * 2) {
    const top = Math.ceil(count / 2);
    return [users.slice(0, top), users.slice(top)];
  }
  const rows = [];
  for (let start = 0; start < count; start += LANDSCAPE_GRID_MAX_PER_ROW) {
    rows.push(users.slice(start, start + LANDSCAPE_GRID_MAX_PER_ROW));
  }
  return rows;
};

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

  // Phone in landscape. Presentation open: presentation on the left and the
  // users in a vertical, scrollable column on the right, first user on top.
  // Presentation minimized: the users fill the screen as a grid (see
  // getLandscapeGridRows), scrolling down once there are more than 2 rows.
  if (isPhoneLandscape) {
    const { width: availWidth, height: availHeight } = landscapeArea;
    const bottomInset = LayoutConstants.ACTIONS_BAR_LANDSCAPE_HEIGHT;

    const onLandscapeLayout = ({ nativeEvent: { layout } }) => {
      const width = Math.round(layout.width);
      const layoutHeight = Math.round(layout.height);
      if (width !== landscapeArea.width || layoutHeight !== landscapeArea.height) {
        setLandscapeArea({ width, height: layoutHeight });
      }
    };

    let usersList;
    if (isPresentationOpen) {
      const columnWidth = Math.min(
        Math.max(availWidth * LANDSCAPE_LIST_SHARE, LANDSCAPE_LIST_MIN_WIDTH),
        LANDSCAPE_LIST_MAX_WIDTH,
      );
      const tileHeight = columnWidth / TILE_ASPECT_RATIO;
      usersList = (
        <FlatList
          key="landscape-column"
          data={videoUsersCopy}
          showsVerticalScrollIndicator={false}
          style={{ width: columnWidth, flexGrow: 0 }}
          // Last tiles can scroll above the collapsed actions bar
          contentContainerStyle={{ gap: TILE_GAP, paddingBottom: bottomInset }}
          keyExtractor={(item) => item.userId}
          renderItem={({ item }) => (
            <Styled.LandscapeTile tileWidth={columnWidth} tileHeight={tileHeight}>
              {renderTile(item)}
            </Styled.LandscapeTile>
          )}
          initialNumToRender={4}
        />
      );
    } else {
      const rows = getLandscapeGridRows(videoUsersCopy || []);
      const scrollable = rows.length > LANDSCAPE_GRID_MAX_VISIBLE_ROWS;
      const visibleRows = Math.min(rows.length, LANDSCAPE_GRID_MAX_VISIBLE_ROWS) || 1;
      // One row fills the whole height, two split it (the actions bar overlays
      // them when shown, like the presentation). Further rows keep that same
      // height below the fold: scroll down to see them; the last one can scroll
      // above the bar.
      const rowHeight = (availHeight - TILE_GAP * (visibleRows - 1)) / visibleRows;
      // Rows below the fold that aren't full yet don't stretch: their tiles are
      // the same size as the tiles of a full row of 4, centered.
      const fullRowTileWidth = (availWidth - TILE_GAP * (LANDSCAPE_GRID_MAX_PER_ROW - 1))
        / LANDSCAPE_GRID_MAX_PER_ROW;
      usersList = (
        <FlatList
          key="landscape-grid"
          data={rows}
          showsVerticalScrollIndicator={false}
          scrollEnabled={scrollable}
          style={{ width: availWidth, flexGrow: 0 }}
          contentContainerStyle={{
            gap: TILE_GAP,
            paddingBottom: scrollable ? bottomInset : 0,
          }}
          keyExtractor={(row) => row.map((user) => user.userId).join('-')}
          renderItem={({ item: row, index }) => {
            const isUnfilledExtraRow = index >= LANDSCAPE_GRID_MAX_VISIBLE_ROWS
              && row.length < LANDSCAPE_GRID_MAX_PER_ROW;
            return (
              <Styled.LandscapeGridRow rowHeight={rowHeight}>
                {row.map((user) => (
                  <Styled.LandscapeGridTile
                    key={user.userId}
                    tileWidth={isUnfilledExtraRow ? fullRowTileWidth : null}
                  >
                    {renderTile(user)}
                  </Styled.LandscapeGridTile>
                ))}
              </Styled.LandscapeGridRow>
            );
          }}
          initialNumToRender={LANDSCAPE_GRID_MAX_VISIBLE_ROWS + 1}
        />
      );
    }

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
            {usersList}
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
