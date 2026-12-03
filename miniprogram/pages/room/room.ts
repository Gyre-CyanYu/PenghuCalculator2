import storage from 'utils/storage';

const app = getApp<IAppOption>();

type SeatTuple = ['东', '南', '西', '北']

const OPERATION_MAP: Record<OperationInput, OperationDisplay> = {
  '碰': '碰', '扫': '扫', '坎': '坎',
  '跑': '跑', '提': '提', '蛇': '蛇',
  '胡': '胡', '臭': '臭庄',
  '碰胡': '碰胡', '胡碰': '碰胡',
  '扫胡': '扫胡', '胡扫': '扫胡',
  '跑胡': '跑胡', '胡跑': '跑胡',
  '提胡': '提龙连胡', '胡提': '提龙连胡',
  '胡胡': '天胡',
  '坎坎': '七对', '蛇蛇': '双龙',
}

interface RoomPageData {
  openid: string,
  roomCode: string,

  memberDataList: MemberData[],
  actionGroupList: (ActionGroup | TempActionGroup)[],

  isGamePlaying: number,
  round: number,

  isPlayer: boolean,
  playerDataList: UserData[],
  dealer: string,
  holdDealer: number,

  isNextPlayer: boolean,
  nextPlayerDataTuple: [UserData | {}, UserData | {}, UserData | {}, UserData | {}],
  nextDealer: string,

  watcher: DB.RealtimeListener | null,

  onLoading: boolean,
  onRefreshing: boolean,

  seatTuple: SeatTuple,
  statusButtonDisabled: boolean,

  bottomGroup: string,

  keyboardVisible: boolean,
  keyboardSelectorVisible: boolean,
  isOperationPanel: boolean,
  confirmButtonDisabled: boolean,

  selectedPlayer: string,
  selectedMemberMap: Record<string, boolean>,

  keyboardInput: KeyboardInput,
  keyboardDisplay: KeyboardDisplay,

  settleVisible: boolean
}

Component({
  data: {
    openid: '',
    roomCode: '',

    memberDataList: [],
    actionGroupList: [],

    isGamePlaying: 0,
    round: 0,
    
    isPlayer: false,
    playerDataList: [],
    dealer: '',
    holdDealer: 1,

    isNextPlayer: false,
    nextPlayerDataTuple: [{}, {}, {}, {}],
    nextDealer: '',
    
    watcher: null,

    onLoading: true,
    onRefreshing: false,

    seatTuple: ['东', '南', '西', '北'],
    statusButtonDisabled: true,

    bottomGroup: '',

    keyboardVisible: false,
    keyboardSelectorVisible: false,
    isOperationPanel: true,
    confirmButtonDisabled: true,

    selectedPlayer: '',
    selectedMemberMap: {},

    keyboardInput: '',
    keyboardDisplay: '',

    settleVisible: false
  } as RoomPageData,

  observers: {
    'actionGroupList': function (): void {
      this.scrollToBottom();
    },

    'isGamePlaying': function (): void {
      const statusButtonDisabled: boolean = this.data.isGamePlaying !== 0;
      this.setData({ statusButtonDisabled });
      this.toggleConfirmButtonDisabled();

      if (this.data.isGamePlaying === -1) {
        this.showSettle();
      }
    },
    
    'playerDataList': function (): void {
      const isPlayer: boolean = this.data.playerDataList.some(playerData => playerData.openid === this.data.openid);
      this.setData({ isPlayer });
    },

    'nextPlayerDataTuple': function (): void {
      const isNextPlayer: boolean = this.data.nextPlayerDataTuple.some(nextPlayerData =>
        'openid' in nextPlayerData && nextPlayerData.openid === this.data.openid
      );
      this.setData({ isNextPlayer });
    },

    'isOperationPanel': function (): void {
      this.toggleConfirmButtonDisabled();
      this.toggleKeyboardSelectorVisible();
    },

    'selectedMemberMap': function (): void {
      this.toggleConfirmButtonDisabled();
    },
    
    'keyboardInput': function (): void {
      this.toggleConfirmButtonDisabled();
      this.handleKeyboardDisplay();
      this.toggleKeyboardSelectorVisible();
    }
  },

  methods: {
    onLoad() {
      this.setData({ openid: app.globalData.userData.openid });
    },

    onShow() {
      if (this.data.roomCode !== app.globalData.currentRoomCode) {
        this.setData({ onLoading: true });
        wx.showLoading({
          title: '加载中',
          mask: true
        });
      } else {
        this.setData({ onLoading: false });
      }

      wx.setKeepScreenOn({ keepScreenOn: true });
      wx.setNavigationBarTitle({ title: '房间' + app.globalData.currentRoomCode });
      this.setData({ roomCode: app.globalData.currentRoomCode });

      if (this.data.roomCode) {
        this.getCachedData();
        this.watchRoomData();
      } else {
        this.setData({ onLoading: false });
        wx.hideLoading();
      }
    },

    onHide() {
      wx.setKeepScreenOn({ keepScreenOn: false });
      this.closeWatcher();
    },

    onPullDownRefresh() {
      this.setData({ onRefreshing: true });

      if (this.data.roomCode) {
        this.watchRoomData();
      } else {
        this.setData({ onRefreshing: false });
        wx.stopPullDownRefresh();
      }
    },

    onShareAppMessage() {
      const shareData = {
        title: '碰胡计分器',
        path: '/pages/home/home',
        imageUrl: '/images/PenghuCalculator5_4.jpg'
      }

      if (this.data.roomCode && this.data.isGamePlaying !== -1) {
        shareData.title = `${app.globalData.userData.nickname}分享了房间${ this.data.roomCode }`;
        shareData.path += `?roomCode=${ this.data.roomCode }`;
      }

      return shareData
    },

    getCachedData(): void {
      const cachedUserDataMap: Record<string, UserData> = wx.getStorageSync('userDataMap') || {};
      const cachedRoomData: Partial<CachedRoomData> = wx.getStorageSync('room') || {};

      if (cachedRoomData.roomCode !== this.data.roomCode) {
        return
      }

      const {
        memberList = [],
        actionGroupList: cachedActionGroupList = [],
        scoresMap = {},

        isGamePlaying = 0,
        round = 0,

        playerList = [],
        dealer = '',
        holdDealer = 1,

        roundScoresMap = {},

        nextPlayerTuple = ['', '', '', ''],
        nextDealer = ''
      } = cachedRoomData;

      const memberDataList: MemberData[] = memberList.map(member => ({
        ...(cachedUserDataMap[member] ?? {
          openid: member,
          avatarSrc: '',
          avatarFileID: '',
          nickname: ''
        }),

        scores: scoresMap[member] ?? 0,
        roundScores: roundScoresMap[member] ?? 0
      }));

      const actionGroupList: ActionGroup[] = cachedActionGroupList.map(cachedActionGroup => {
        const actionDataList: ActionData[] = cachedActionGroup.actionDataList.map(cachedActionData => {
          const { payer, receiver, ...rest } = cachedActionData;

          return {
            ...rest,

            payerData: cachedUserDataMap[payer] ?? {
              openid: payer,
              avatarSrc: '',
              avatarFileID: '',
              nickname: ''
            },

            receiverData: cachedUserDataMap[receiver] ?? {
              openid: receiver,
              avatarSrc: '',
              avatarFileID: '',
              nickname: ''
            }
          }
        });

        return {
          ...cachedActionGroup,
          actionDataList
        }
      });

      const playerDataList: UserData[] = playerList.map(player => cachedUserDataMap[player] ?? {
        openid: player,
        avatarSrc: '',
        avatarFileID: '',
        nickname: ''
      });

      const nextPlayerDataTuple = nextPlayerTuple.map(nextPlayer => {
        if (!nextPlayer) {
          return {}
        }

        return cachedUserDataMap[nextPlayer] ?? {
          openid: nextPlayer,
          avatarSrc: '',
          avatarFileID: '',
          nickname: ''
        }
      }) as [UserData | {}, UserData | {}, UserData | {}, UserData | {}];

      this.setData({
        memberDataList, actionGroupList,
        isGamePlaying, round,
        playerDataList, dealer, holdDealer,
        nextPlayerDataTuple, nextDealer
      });
    },

    async watchRoomData(): Promise<void> {
      try {
        await this.closeWatcher();
        const db = wx.cloud.database();

        const watcher = db.collection('rooms').where({
          roomCode: this.data.roomCode
        }).watch({
          onChange: async (snapshot) => {
            const docChange = snapshot.docChanges[0];
            const dataType = docChange.dataType;
            const databaseRoomData = docChange.doc as DatabaseRoomData;

            if (dataType === 'init') {
              await this.initializeMemberData(databaseRoomData);
              this.updateActionGroupList(databaseRoomData, true);
              this.initializeGameData(databaseRoomData);
              this.cacheUserDataMap(databaseRoomData.memberList);
              this.cacheRoomData(databaseRoomData);
            } else if (dataType === 'update') {
              const updatedFields = docChange.updatedFields!;

              const updatedMember = Object.keys(updatedFields).find(updatedField => updatedField.startsWith('memberList'));

              if (updatedMember) {
                await this.updateMemberData(databaseRoomData, updatedFields[updatedMember]);
                this.cacheUserDataMap([updatedFields[updatedMember]]);
                this.cacheRoomData(databaseRoomData, ['memberList']);
              }

              const updatedScoresMemberList = Object.keys(updatedFields).filter(
                updatedField => updatedField.startsWith('scoresMap')
              ).map(updatedField => updatedField.replace('scoresMap.', ''));

              if (updatedScoresMemberList.length) {
                this.updateScores(databaseRoomData, updatedScoresMemberList);
                this.cacheRoomData(databaseRoomData, ['scoresMap']);
              }

              const updatedRoundScoresMemberList = Object.keys(updatedFields).filter(
                updatedField => updatedField.startsWith('roundScoresMap')
              ).map(updatedField => updatedField.replace('roundScoresMap.', ''));

              if (updatedRoundScoresMemberList.length) {
                this.updateRoundScores(databaseRoomData, updatedRoundScoresMemberList);
                this.cacheRoomData(databaseRoomData, ['roundScoresMap']);
              }

              const updatedActionDataList = Object.keys(updatedFields).find(updatedField => updatedField.startsWith('actionDataList'));

              if (updatedActionDataList) {
                this.updateActionGroupList(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['actionGroupList']);
              }

              if ('isGamePlaying' in updatedFields) {
                this.updateIsGamePlaying(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['isGamePlaying']);
              }

              if ('round' in updatedFields) {
                this.updateRound(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['round']);
              }

              if ('playerList' in updatedFields) {
                this.updatePlayerDataList(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['playerList']);
              }

              if ('dealer' in updatedFields) {
                this.updateDealer(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['dealer']);
              }

              if ('holdDealer' in updatedFields) {
                this.updateHoldDealer(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['holdDealer']);
              }

              if ('nextPlayerTuple' in updatedFields) {
                this.updateNextPlayerDataTuple(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['nextPlayerTuple']);
              }

              if ('nextDealer' in updatedFields) {
                this.updateNextDealer(databaseRoomData);
                this.cacheRoomData(databaseRoomData, ['nextDealer']);
              }
            }

            if (this.data.onLoading) {
              this.setData({ onLoading: false });
              wx.hideLoading();
            }

            if (this.data.onRefreshing) {
              this.setData({ onRefreshing: false });
              wx.stopPullDownRefresh();
            }
          },

          onError: (err) => {
            console.warn('监听错误', err);

            if (this.data.onLoading) {
              this.setData({ onLoading: false });
              wx.hideLoading();
            }

            if (this.data.onRefreshing) {
              this.setData({ onRefreshing: false });
              wx.stopPullDownRefresh();
            }

            wx.showToast({
              title: '加载异常，请刷新重试',
              icon: 'none'
            });
          }
        });

        this.setData({ watcher });
      } catch (err) {
        console.error('开启监听器错误', err);

        if (this.data.onLoading) {
          this.setData({ onLoading: false });
          wx.hideLoading();
        }

        if (this.data.onRefreshing) {
          this.setData({ onRefreshing: false });
          wx.stopPullDownRefresh();
        }

        wx.showToast({
          title: '加载失败，请刷新重试',
          icon: 'none'
        });
      }
    },

    async closeWatcher(): Promise<void> {
      const watcher = this.data.watcher;

      if (watcher) {
        try {
          await watcher.close();
          await new Promise(resolve => setTimeout(resolve, 500));
        } catch(err) {
          console.warn('关闭监听器错误', err);
        } finally {
          this.setData({ watcher: null });
        }
      }
    },

    async initializeMemberData(databaseRoomData: DatabaseRoomData): Promise<void> {
      const { memberList, scoresMap, roundScoresMap } = databaseRoomData;

      try {
        const { result } = await wx.cloud.callFunction({
          name: 'P2_getUserDataList',
          data: { userList: memberList.filter(member => member !== this.data.openid) }
        }) as CallFunctionResult<ClientDatabaseUserData[]>;
        
        if (result.code !== 200) {
          throw result;
        }

        const databaseUserDataList = result.data;
        const cachedMemberDataList = this.data.memberDataList;
  
        const memberDataList: MemberData[] = await Promise.all(databaseUserDataList.map(async databaseUserData => {
          const memberData: MemberData = {
            openid: databaseUserData.openid,
            avatarSrc: databaseUserData.avatarFileID,
            avatarFileID: databaseUserData.avatarFileID,
            nickname: databaseUserData.nickname,
            scores: scoresMap[databaseUserData.openid],
            roundScores: roundScoresMap[databaseUserData.openid]
          }

          if (databaseUserData.avatarFileID) {
            const cachedAvatarSrc = cachedMemberDataList.find(cachedMemberData => cachedMemberData.openid === databaseUserData.openid)?.avatarSrc ?? '';
            memberData.avatarSrc = await storage.cacheImage(databaseUserData.avatarFileID, databaseUserData.avatarUrl, cachedAvatarSrc);
          }

          return memberData
        }));

        memberDataList.unshift({
          ...app.globalData.userData,
          scores: scoresMap[app.globalData.userData.openid],
          roundScores: roundScoresMap[app.globalData.userData.openid]
        });
  
        this.setData({ memberDataList });
      } catch (err) {
        console.error('初始化成员信息列表失败', err);
        wx.showToast({
          title: '加载失败',
          icon: 'error'
        });
      }
    },

    async updateMemberData(databaseRoomData: DatabaseRoomData, openid: string): Promise<void> {
      try {
        const { result } = await wx.cloud.callFunction({
          name: 'P2_getUserDataList',
          data: { userList: [openid] }
        }) as CallFunctionResult<ClientDatabaseUserData[]>;
        
        if (result.code !== 200) {
          throw result;
        }

        const databaseUserData = result.data[0];

        const memberData: MemberData = {
          openid,
          avatarSrc: databaseUserData.avatarFileID,
          avatarFileID: databaseUserData.avatarFileID,
          nickname: databaseUserData.nickname,
          scores: databaseRoomData.scoresMap[openid],
          roundScores: databaseRoomData.roundScoresMap[openid]
        }

        if (databaseUserData.avatarFileID) {  
          memberData.avatarSrc = await storage.cacheImage(databaseUserData.avatarFileID, databaseUserData.avatarUrl);
        }

        const memberDataList = this.data.memberDataList;
        memberDataList.push(memberData);

        this.setData({ memberDataList });
      } catch (err) {
        console.error('更新成员信息列表失败', err);
        wx.showToast({
          title: '加载失败',
          icon: 'error'
        });
      }
    },

    updateScores(databaseRoomData: DatabaseRoomData, memberList: string[]): void {
      const { scoresMap } = databaseRoomData;
      const memberDataList = this.data.memberDataList;

      memberList.forEach(member => {
        memberDataList.find(
          memberData => memberData.openid === member
        )!.scores = scoresMap[member];
      });

      this.setData({ memberDataList });
    },

    updateRoundScores(databaseRoomData: DatabaseRoomData, memberList: string[]): void {
      const { roundScoresMap } = databaseRoomData;
      const memberDataList = this.data.memberDataList;

      memberList.forEach(member => {
        memberDataList.find(
          memberData => memberData.openid === member
        )!.roundScores = roundScoresMap[member];
      });

      this.setData({ memberDataList });
    },

    updateActionGroupList(databaseRoomData: DatabaseRoomData, isInit: boolean = false): void {
      const { actionDataList } = databaseRoomData;
      const actionGroupList = isInit ? [] : this.data.actionGroupList;

      const lastActionData: ActionData = actionGroupList.filter(
        actionGroup => !actionGroup.isTemp
      ).flatMap(
        actionGroup => actionGroup.actionDataList
      ).reduce((currentActionData, actionData) => {
        if (actionData.actionid > currentActionData.actionid) {
          return actionData;
        } else {
          return currentActionData;
        }
      }, { actionid: -1, round: 0 } as ActionData);

      const lastActionid: number = lastActionData.actionid;
      let lastActionRound: number = lastActionData.round;

      actionDataList.slice(lastActionid + 1).forEach(databaseActionData => {
        const {
          actionid, group,
          isUndo,
          payer, receiver,
          name, scores, round
        } = databaseActionData;

        const {
          scores: payerScores, roundScores: payerRoundScores,
          ...payerData
        } = this.data.memberDataList.find(memberData => memberData.openid === payer)!;

        const {
          scores: receiverScores, roundScores: receiverRoundScores,
          ...receiverData
        } = this.data.memberDataList.find(memberData => memberData.openid === receiver)!;
        
        const actionData: ActionData = {
          actionid,
          group,

          isUndo,

          payerData,
          receiverData,

          name,
          scores,
          round
        }

        if (actionid === group) {
          const isNewRound: boolean = round > lastActionRound;

          const actionGroup: ActionGroup = {
            group,
            payerList: [payer],
            receiverList: [receiver],

            isUndo,
            isTemp: false,
            isNewRound,
            totalScores: scores,

            actionDataList: [actionData]
          }

          actionGroupList.push(actionGroup);
          lastActionRound = round;
        } else {
          const actionGroup = actionGroupList.find(actionGroup => actionGroup.group === group && !actionGroup.isTemp)! as ActionGroup;

          if (!actionGroup.payerList.includes(payer)) {
            actionGroup.payerList.push(payer);
          }

          if (!actionGroup.receiverList.includes(receiver)) {
            actionGroup.receiverList.push(receiver);
          }

          if (actionData.isUndo && !actionGroup.isUndo) {
            actionGroup.isUndo = true;

            actionGroup.actionDataList.forEach(actionData => {
              actionData.isUndo = true;
            });
          }

          actionGroup.totalScores += scores;
          actionGroup.actionDataList.push(actionData);
        }
      });

      this.setData({ actionGroupList });
    },

    initializeGameData(databaseRoomData: DatabaseRoomData): void {
      this.updateIsGamePlaying(databaseRoomData);
      this.updateRound(databaseRoomData);

      this.updatePlayerDataList(databaseRoomData);
      this.updateDealer(databaseRoomData);
      this.updateHoldDealer(databaseRoomData);

      this.updateNextPlayerDataTuple(databaseRoomData);
      this.updateNextDealer(databaseRoomData);
    },

    updateIsGamePlaying(databaseRoomData: DatabaseRoomData): void {
      this.setData({ isGamePlaying: databaseRoomData.isGamePlaying });
    },

    updateRound(databaseRoomData: DatabaseRoomData): void {
      this.setData({ round: databaseRoomData.round });
    },

    updatePlayerDataList(databaseRoomData: DatabaseRoomData): void {
      const playerDataList: UserData[] = databaseRoomData.playerList.map(player => {
        const {
          scores, roundScores,
          ...playerData
        } = this.data.memberDataList.find(memberData => memberData.openid === player)!;

        return playerData;
      });
      
      this.setData({ playerDataList });
    },

    updateDealer(databaseRoomData: DatabaseRoomData): void {
      this.setData({ dealer: databaseRoomData.dealer });
    },

    updateHoldDealer(databaseRoomData: DatabaseRoomData): void {
      this.setData({ holdDealer: databaseRoomData.holdDealer });
    },

    updateNextPlayerDataTuple(databaseRoomData: DatabaseRoomData): void {
      const nextPlayerDataTuple = databaseRoomData.nextPlayerTuple.map(nextPlayer => {
        if (!nextPlayer) {
          return {}
        }

        const {
          scores, roundScores,
          ...nextPlayerData
        } = this.data.memberDataList.find(memberData => memberData.openid === nextPlayer)!;
        
        return nextPlayerData
      }) as [UserData | {}, UserData | {}, UserData | {}, UserData | {}];

      this.setData({ nextPlayerDataTuple });
    },

    updateNextDealer(databaseRoomData: DatabaseRoomData): void {
      this.setData({ nextDealer: databaseRoomData.nextDealer });
    },

    cacheUserDataMap(memberList: string[]): void {
      try {
        const cachedUserDataMap: Record<string, UserData> = wx.getStorageSync('userDataMap') || {};

        memberList.forEach(member => {
          const {
            scores, roundScores,
            ...rest
          } = this.data.memberDataList.find(memberData => memberData.openid === member)!;

          cachedUserDataMap[member] = rest;
        });

        wx.setStorageSync('userDataMap', cachedUserDataMap);
      } catch (err) {
        console.warn('缓存用户信息失败', err);
      }
    },

    cacheRoomData(databaseRoomData: DatabaseRoomData, fieldList?: (keyof RoomPageCachedRoomData)[]): void {
      const cachedRoomData: CachedRoomData = wx.getStorageSync('room') || {};
      const isReplace: boolean = cachedRoomData.roomCode !== this.data.roomCode;
      const updatedRoomData: Partial<RoomPageCachedRoomData> = { roomCode: this.data.roomCode };

      const need = (field: keyof RoomPageCachedRoomData): boolean => isReplace || !fieldList?.length || fieldList.includes(field);

      if (need('memberList')) {
        updatedRoomData.memberList = databaseRoomData.memberList.filter(member => member !== this.data.openid);
        updatedRoomData.memberList.unshift(this.data.openid);
      }

      if (need('actionGroupList')) {
        updatedRoomData.actionGroupList = this.data.actionGroupList.filter(actionGroup => !actionGroup.isTemp).map(actionGroup => {
          const actionDataList: CachedActionData[] = actionGroup.actionDataList.map(actionData => {
            const { payerData, receiverData, ...rest } = actionData;

            return {
              ...rest,
              payer: payerData.openid,
              receiver: receiverData.openid
            }
          });

          return {
            ...actionGroup,
            actionDataList
          }
        });
      }

      if (need('scoresMap')) {
        updatedRoomData.scoresMap = databaseRoomData.scoresMap;
      }

      if (need('isGamePlaying')) {
        updatedRoomData.isGamePlaying = databaseRoomData.isGamePlaying;
      }

      if (need('round')) {
        updatedRoomData.round = databaseRoomData.round;
      }

      if (need('playerList')) {
        updatedRoomData.playerList = databaseRoomData.playerList;
      }

      if (need('dealer')) {
        updatedRoomData.dealer = databaseRoomData.dealer;
      }

      if (need('holdDealer')) {
        updatedRoomData.holdDealer = databaseRoomData.holdDealer;
      }

      if (need('roundScoresMap')) {
        updatedRoomData.roundScoresMap = databaseRoomData.roundScoresMap;
      }

      if (need('nextPlayerTuple')) {
        updatedRoomData.nextPlayerTuple = databaseRoomData.nextPlayerTuple;
      }

      if (need('nextDealer')) {
        updatedRoomData.nextDealer = databaseRoomData.nextDealer;
      }

      try {
        if (isReplace) {
          wx.setStorageSync('room', updatedRoomData);
        } else {
          wx.setStorageSync('room', { ...cachedRoomData, ...updatedRoomData });
        }
      } catch (err) {
        console.warn('缓存房间信息失败', err);
      }
    },

    async handleBePlayer(e: WechatMiniprogram.BaseEvent): Promise<void> {
      this.setData({ statusButtonDisabled: true });

      try {
        const { result } = await wx.cloud.callFunction({
          name: 'P2_updateNextPlayerTuple',
          data: {
            roomCode: this.data.roomCode,
            seat: e.currentTarget.dataset.seat
          }
        }) as CallFunctionResult<null>;

        if (result.code === 403) {
          wx.showToast({
            title: `${result.message}`,
            icon: 'none'
          });
        } else if (result.code !== 200) {
          throw result
        }
      } catch (err) {
        console.error('切换座位失败', err);
        wx.showToast({
          title: '切换座位失败',
          icon: 'error'
        });
      }

      this.setData({ statusButtonDisabled: false });
    },

    handleConfirm(): void {
      if (this.data.isOperationPanel) {
        this.takeOperation();
      } else {
        this.transferScores();
      }

      this.closeKeyboard();
    },

    async takeOperation(): Promise<void> {
      const nextPlayerDataTuple = this.data.nextPlayerDataTuple.filter(nextPlayerData => 'openid' in nextPlayerData);

      if (nextPlayerDataTuple.length !== 4) {
        wx.showToast({
          title: '上桌人数不足',
          icon: 'none'
        });

        return
      }

      const payer: string = this.data.selectedPlayer;
      const actionName = this.data.keyboardDisplay as OperationDisplay;

      const currentActionGroupList = this.data.actionGroupList;
      const receiverData: UserData = app.globalData.userData;

      const group: number = currentActionGroupList.flatMap(
        actionGroup => actionGroup.actionDataList
      ).reduce((actionid, actionData) => {
        if (actionData.actionid > actionid) {
          return actionData.actionid;
        } else {
          return actionid;
        }
      }, -1) + 1;

      const tempActionGroup: TempActionGroup = {
        group,
        payerList: [],
        receiverList: [this.data.openid],

        isUndo: false,
        isTemp: true,
        isNewRound: false,
        totalScores: 0,

        actionDataList: []
      }

      if (payer) {
        const {
          scores: payerScores, roundScores: payerRoundScores,
          ...payerData
        } = this.data.memberDataList.find(memberData => memberData.openid === payer)!;

        tempActionGroup.payerList.push(payer);
        tempActionGroup.actionDataList.push({
          actionid: group,
          group,

          isUndo: false,

          payerData,
          receiverData,

          name: actionName,
          scores: 0,
          round: this.data.round
        });
      } else {
        nextPlayerDataTuple.filter(
          nextPlayerData => nextPlayerData.openid !== this.data.openid
        ).forEach((nextPlayerData, index) => {
          tempActionGroup.payerList.push(nextPlayerData.openid);
          tempActionGroup.actionDataList.push({
            actionid: group + index,
            group,

            isUndo: false,

            payerData: nextPlayerData,
            receiverData,

            name: actionName,
            scores: 0,
            round: this.data.round
          })
        });
      }

      currentActionGroupList.push(tempActionGroup);
      this.setData({ actionGroupList: currentActionGroupList });

      try {
        const { result } = await wx.cloud.callFunction({
          name: 'P2_takeOperation',
          data: {
            roomCode: this.data.roomCode,
            payer,
            actionName
          }
        }) as CallFunctionResult<null>;

        if (result.code === 403) {
          wx.showToast({
            title: `${result.message}`,
            icon: 'none'
          });
        } else if (result.code !== 200) {
          throw result
        }
      } catch (err) {
        console.error('收取失败', err);
        wx.showToast({
          title: '收取失败',
          icon: 'error'
        });
      }

      const actionGroupList = this.data.actionGroupList.filter(
        actionGroup => !(actionGroup.group === group && actionGroup.isTemp)
      );

      this.setData({ actionGroupList });
    },

    async transferScores(): Promise<void> {
      const receiverList: string[] = Object.keys(this.data.selectedMemberMap).filter(selectedMember => this.data.selectedMemberMap[selectedMember]);
      const scores: number = Number(this.data.keyboardDisplay) ?? 0;

      const currentActionGroupList = this.data.actionGroupList;
      const payerData: UserData = app.globalData.userData;

      const group: number = currentActionGroupList.flatMap(
        actionGroup => actionGroup.actionDataList
      ).reduce((actionid, actionData) => {
        if (actionData.actionid > actionid) {
          return actionData.actionid;
        } else {
          return actionid;
        }
      }, -1) + 1;

      const actionDataList: TempActionData[] = receiverList.map((receiver, index) => {
        const {
          scores: receiverScores, roundScores: receiverRoundScores,
          ...receiverData
        } = this.data.memberDataList.find(memberData => memberData.openid === receiver)!;
        
        return {
          actionid: group + index,
          group,

          isUndo: false,

          payerData,
          receiverData,

          name: '支出分值',
          scores: 0,
          round: this.data.round
        }
      });

      const tempActionGroup: TempActionGroup = {
        group,
        payerList: [this.data.openid],
        receiverList,

        isUndo: false,
        isTemp: true,
        isNewRound: false,
        totalScores: 0,

        actionDataList
      }

      currentActionGroupList.push(tempActionGroup);
      this.setData({ actionGroupList: currentActionGroupList });

      try {
        const { result } = await wx.cloud.callFunction({
          name: 'P2_transferScores',
          data: {
            roomCode: this.data.roomCode,
            receiverList,
            scores
          }
        }) as CallFunctionResult<null>;

        if (result.code === 403) {
          wx.showToast({
            title: `${result.message}`,
            icon: 'none'
          });
        } else if (result.code !== 200) {
          throw result
        }
      } catch (err) {
        console.error('支出失败', err);
        wx.showToast({
          title: '支出失败',
          icon: 'error'
        });
      }

      const actionGroupList = this.data.actionGroupList.filter(
        actionGroup => !(actionGroup.group === group && actionGroup.isTemp)
      );

      this.setData({ actionGroupList });
    },

    async undoAction(e: WechatMiniprogram.CustomEvent): Promise<void> {
      const group: number = Number(e.detail.value);

      const currentActionGroupList = this.data.actionGroupList;
      const actionGroup = currentActionGroupList.find(
        actionGroup => actionGroup.group === group && !actionGroup.isTemp
      )!;

      const newGroup: number = currentActionGroupList.flatMap(
        actionGroup => actionGroup.actionDataList
      ).reduce((actionid, actionData) => {
        if (actionData.actionid > actionid) {
          return actionData.actionid;
        } else {
          return actionid;
        }
      }, -1) + 1;

      const actionDataList: TempActionData[] = actionGroup.actionDataList.map((actionData, index) => {
        const { payerData, receiverData } = actionData;
        const name = '撤回' + actionData.name as UndoActionName;

        return {
          actionid: newGroup + index,
          group: newGroup,

          isUndo: false,

          payerData,
          receiverData,

          name,
          scores: 0,
          round: this.data.round
        }
      });

      const { payerList, receiverList } = actionGroup;
      const tempActionGroup: TempActionGroup = {
        group: newGroup,
        payerList,
        receiverList,

        isUndo: false,
        isTemp: true,
        isNewRound: false,
        totalScores: 0,

        actionDataList
      }

      currentActionGroupList.push(tempActionGroup);
      this.setData({ actionGroupList: currentActionGroupList });

      try {
        const { result } = await wx.cloud.callFunction({
          name: 'P2_undoAction',
          data: {
            roomCode: this.data.roomCode,
            group
          }
        }) as CallFunctionResult<null>;

        if (result.code === 403) {
          wx.showToast({
            title: `${result.message}`,
            icon: 'none'
          });
        } else if (result.code !== 200) {
          throw result
        }
      } catch (err) {
        console.error('撤回失败', err);
        wx.showToast({
          title: '撤回失败',
          icon: 'error'
        });
      }

      const actionGroupList = this.data.actionGroupList.filter(
        actionGroup => !(actionGroup.group === newGroup && actionGroup.isTemp)
      );

      this.setData({ actionGroupList });
    },

    scrollToBottom(): void {
      const bottomGroup: string = 'index' + (this.data.actionGroupList.length - 1);
      this.setData({ bottomGroup });
    },

    toggleConfirmButtonDisabled(): void {
      let confirmButtonDisabled: boolean = true;

      if (this.data.isGamePlaying !== -1 && this.data.keyboardInput) {
        confirmButtonDisabled = this.data.isOperationPanel
          ? !this.data.isPlayer && !this.data.isNextPlayer
          : Object.values(this.data.selectedMemberMap).every(selectedMember => selectedMember === false);
      }

      this.setData({ confirmButtonDisabled });
    },

    toggleKeyboardSelectorVisible(): void {
      if (!this.data.isOperationPanel || ['碰', '跑', '胡', '碰胡', '跑胡'].includes(this.data.keyboardDisplay)) {
        this.setData({ keyboardSelectorVisible: true });
      } else {
        this.setData({
          keyboardSelectorVisible: false,
          selectedPlayer: ''
        });
      }
    },

    onSelectedPlayerChange(e: WechatMiniprogram.BaseEvent): void {
      const selectedPlayer: string = e.currentTarget.dataset.openid;

      if (this.data.selectedPlayer === selectedPlayer) {
        this.setData({ selectedPlayer: '' });
      } else {
        this.setData({ selectedPlayer });
      }
    },

    onSelectedMemberChange(e: WechatMiniprogram.BaseEvent): void {
      const selectedMember: string = e.currentTarget.dataset.openid;
      const selectedMemberMap = this.data.selectedMemberMap;

      if (selectedMemberMap[selectedMember]) {
        selectedMemberMap[selectedMember] = false;
      } else {
        selectedMemberMap[selectedMember] = true;
      }

      this.setData({ selectedMemberMap });
    },

    onBackspace(): void {
      const keyboardInput = this.data.keyboardInput;
      
      if (keyboardInput.length > 0) {
        this.setData({ keyboardInput: keyboardInput.slice(0, -1) as KeyboardInput });
      }
    },

    onOperationInputChange(e: WechatMiniprogram.BaseEvent): void {
      const operationInput: OperationInput = e.currentTarget.dataset.value;
      const keyboardInput = this.data.keyboardInput + operationInput as OperationInput;

      if (OPERATION_MAP[keyboardInput]) {
        this.setData({ keyboardInput });
      }
    },

    onNumberInputChange(e: WechatMiniprogram.BaseEvent): void {
      const numberInput: NumberInput = e.currentTarget.dataset.value;

      if (this.data.keyboardInput ? this.data.keyboardInput.length < 3 : numberInput !== '0') {
        this.setData({ keyboardInput: (this.data.keyboardInput + numberInput) as NumberInput });
      }
    },

    handleKeyboardDisplay(): void {
      const keyboardInput = this.data.keyboardInput;

      if (this.data.isOperationPanel) {
        if (keyboardInput === '胡胡') {
          if (this.data.nextDealer === this.data.openid) {
            this.setData({ keyboardDisplay: '天胡' });
          } else {
            this.setData({ keyboardDisplay: '地胡' });
          }
        } else if (keyboardInput) {
          this.setData({ keyboardDisplay: OPERATION_MAP[keyboardInput as OperationInput] });
        } else {
          this.setData({ keyboardDisplay: '' });
        }
      } else {
        if (keyboardInput) {
          this.setData({ keyboardDisplay: keyboardInput as NumberInput });
        } else {
          this.setData({ keyboardDisplay: '0' });
        }
      }
    },

    switchKeyboard(): void {
      this.setData({
        isOperationPanel: !this.data.isOperationPanel,

        selectedPlayer: '',
        selectedMemberMap: {},

        keyboardInput: ''
      });
    },

    onKeyboardVisibleChange(e: WechatMiniprogram.CustomEvent): void {
      this.setData({ keyboardVisible: e.detail.visible });
    },

    showKeyboard(): void {
      if (this.data.roomCode) {
        const isOperationPanel = this.data.isGamePlaying !== -1 && (this.data.isPlayer || this.data.isNextPlayer);

        this.setData({
          keyboardVisible: true,
          isOperationPanel,

          keyboardInput: ''
        });
      }
    },

    closeKeyboard(): void {
      this.setData({
        keyboardVisible: false,

        selectedPlayer: '',
        selectedMemberMap: {},

        keyboardInput: ''
      });
    },

    showSettle(): void {
      this.setData({ settleVisible: true });
    },

    closeSettle(): void {
      this.setData({ settleVisible: false });
    },

    navigateToInformation(): void {
      if (this.data.roomCode) {
        wx.navigateTo({ url: '/pages/information/information' });
      }
    },

    navigateToHome(): void {
      wx.switchTab({ url: '/pages/home/home' });
    },

    navigateToHistory(): void {
      wx.switchTab({ url: '/pages/history/history' });
      this.closeSettle();
    }
  }
})