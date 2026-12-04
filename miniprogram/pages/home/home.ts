import dayjs from 'dayjs'
import storage from 'utils/storage'

const app = getApp<IAppOption>();

interface ConfigItem<T extends keyof GameConfig> {
  label: T,
  value: GameConfig[T],
  title: string,
  content: string

  optionList: {
    value: GameConfig[T],
    label: string
  }[]
}

type ConfigData = {
  [T in keyof GameConfig]: ConfigItem<T>
}[keyof GameConfig]

interface HomePageData {
  joinedRoomList: string[],

  roomCodeInput: string,
  joinVisible: boolean,
  joinButtonLoading: boolean,

  configDataList: ConfigData[],
  isInitialized: boolean,
  createVisible: boolean,
  createButtonLoading: boolean,

  noticeDataList: NoticeData[],
  noticeVisible: boolean,
  noticeButtonLoading: boolean,

  isJoinRoom: boolean
}

Page({
  data: {
    joinedRoomList: [],

    roomCodeInput: '',
    joinVisible: false,
    joinButtonLoading: false,

    configDataList: [{
      label: 'mode',
      value: 'addition',
      title: '连庄模式',
      content: '',

      optionList: [
        {value: 'addition', label: '加法'},
        {value: 'multiplication', label: '乘法'}
      ]
    }, {
      label: 'limit',
      value: 4,
      title: '连庄上限',
      content: '',

      optionList: [
        {value: 0, label: '连中'},
        {value: 4, label: '4庄'},
        {value: 8, label: '8庄'}
      ]
    }, {
      label: 'fiveTriWinConsiderHoldDealer',
      value: true,
      title: '庄家五福',
      content: '庄家的五福得分是否根据连庄数叠加',

      optionList: [
        {value: true, label: '考虑连庄'},
        {value: false, label: '不考虑连庄'}
      ]
    }, {
      label: 'heavenWinConsiderHoldDealer',
      value: true,
      title: '庄家天胡',
      content: '庄家的天胡得分是否根据连庄数叠加',

      optionList: [
        {value: true, label: '考虑连庄'},
        {value: false, label: '不考虑连庄'}
      ]
    }],

    isInitialized: false,
    createVisible: false,
    createButtonLoading: false,

    noticeDataList: [],
    noticeVisible: false,
    noticeButtonLoading: false,

    isJoinRoom: false
  } as HomePageData,

  async onLoad(query: { roomCode?: string, scene?: string }) {
    wx.showLoading({
      title: '加载中',
      mask: true
    });

    await Promise.all([app.getCurrentUserData(), (async () => {
      await this.getNoticeList();

      if (this.data.noticeDataList.some(noticeData => noticeData.isImportant)) {
        this.showNotice();
      }
    })()]);

    wx.hideLoading();

    const roomCode: string = query.roomCode || query.scene || '';

    if (roomCode) {
      this.setData({ roomCodeInput: roomCode });

      if (this.data.noticeDataList.some(noticeData => noticeData.isImportant)) {
        this.setData({ isJoinRoom: true });
      } else {
        this.showJoin();
        this.handleJoin();
      }
    }
  },

  async onShow() {
    await this.getJoinedRoomList();
    this.setData({ joinedRoomList: app.globalData.joinedRoomList });
    this.getTabBar().hasJoinedRoom();
  },

  async onPullDownRefresh() {
    await Promise.all([(async () => {
      await this.getJoinedRoomList();
      this.setData({ joinedRoomList: app.globalData.joinedRoomList });
      this.getTabBar().hasJoinedRoom();
    })(), this.getNoticeList()]);

    wx.stopPullDownRefresh();
  },

  onShareAppMessage() {
    return {
      title: '碰胡计分器',
      path: '/pages/home/home',
      imageUrl: '/images/PenghuCalculator5_4.jpg'
    }
  },

  async getJoinedRoomList(): Promise<void> {
    try {
      const { result } = await wx.cloud.callFunction({
        name: 'P2_getJoinedRoomList',
      }) as CallFunctionResult<string[]>;

      if (result.code !== 200) {
        throw result;
      }

      const joinedRoomList: string[] = result.data;
      app.globalData.joinedRoomList = joinedRoomList;

      const { roomCode: cachedRoomCode, qrCodeFileID }: CachedRoomData = wx.getStorageSync('room') || {};

      if (!joinedRoomList.length) {
        app.globalData.currentRoomCode = '';
      } else if (joinedRoomList.includes(cachedRoomCode)) {
        app.globalData.currentRoomCode = cachedRoomCode;
      } else {
        app.globalData.currentRoomCode = joinedRoomList[0];
      }

      if (cachedRoomCode && !joinedRoomList.includes(cachedRoomCode)) {
        wx.removeStorage({ key: 'room' }).catch(err => {
          console.warn('清除房间信息缓存失败', err);
        });

        if (qrCodeFileID) {
          storage.removeImage([qrCodeFileID]);
        }
      }
    } catch (err) {
      console.warn('获取已加入房间列表失败', err);
    }
  },

  async getNoticeList(): Promise<void> {
    try {
      const { result } = await wx.cloud.callFunction({
        name: 'P2_getNoticeDataList',
      }) as CallFunctionResult<NoticeData[]>;
      
      if (result.code !== 200) {
        throw result;
      }
      
      const noticeDataList: NoticeData[] = result.data;
      noticeDataList.forEach(notice => {        
        notice.createdAt = dayjs(notice.createdAt).format('YYYY/MM/DD');
      });

      this.setData({ noticeDataList });
    } catch (err) {
      console.warn('获取有效公告信息列表失败', err);
    }
  },

  async handleJoin(): Promise<void> {
    const roomCode: string = this.data.roomCodeInput;

    if (!/^\d{5}$/.test(roomCode)) {
      wx.showToast({
        title: '请输入5位数字',
        icon: 'none'
      });

      return
    }

    this.setData({ joinButtonLoading: true });

    try {
      const { result } = await wx.cloud.callFunction({
        name: 'P2_updateMemberList',
        data: { roomCode }
      }) as CallFunctionResult<null>;

      if ([200, 201].includes(result.code)) {
        app.globalData.currentRoomCode = roomCode;

        if (!app.globalData.joinedRoomList.includes(roomCode)) {
          app.globalData.joinedRoomList.unshift(roomCode);
        }

        wx.switchTab({ url: '/pages/room/room' });
        this.setData({ joinedRoomList: app.globalData.joinedRoomList });
        this.getTabBar().hasJoinedRoom();
        this.closeJoin();
      } else if ([403, 404].includes(result.code)) {
        await this.getJoinedRoomList();
        this.setData({ joinedRoomList: app.globalData.joinedRoomList });
        this.getTabBar().hasJoinedRoom();

        wx.showToast({
          title: result.message,
          icon: 'none'
        });
      } else {
        throw result;
      }
    } catch(err) {
      console.error('加入房间失败', err);
      wx.showToast({
        title: '加入房间失败',
        icon: 'error'
      });
    }

    this.setData({ joinButtonLoading: false });
  },

  async handleScan(): Promise<void> {
    try {
      const { path } = await wx.scanCode({ scanType: ['qrCode'] });
      const roomCode: string = path.match(/scene=([^&]+)/)?.[1] ?? '';

      if (roomCode) {
        if (!this.data.joinVisible) this.showJoin()

        this.setData({ roomCodeInput: roomCode });
        await this.handleJoin();
      } else {
        wx.showToast({
          title: '二维码无效',
          icon: 'none'
        });
      }
    } catch (err: any) {
      if (err.errMsg === "scanCode:fail cancel") {
        return
      }

      console.error('扫码失败', err);
      wx.showToast({
        title: '扫码失败',
        icon: 'error'
      });
    }
  },

  handleBack(e: WechatMiniprogram.BaseEvent): void {
    const roomCode = e.currentTarget.dataset.roomCode;

    if (app.globalData.currentRoomCode === roomCode) {
      wx.switchTab({ url: '/pages/room/room' });
    } else {
      this.showJoin();
      this.setData({ roomCodeInput: roomCode });
      this.handleJoin();
    }
  },

  async handleCreate(): Promise<void> {
    this.setData({ createButtonLoading: true });

    try {
      const { result } = await wx.cloud.callFunction({
        name: 'P2_createRoomData',
        data: { gameConfig: Object.fromEntries(
          this.data.configDataList.map(configData => [configData.label, configData.value])
        )}
      }) as CallFunctionResult<string>;

      if (result.code === 201) {
        app.globalData.currentRoomCode = result.data;
        app.globalData.joinedRoomList.unshift(result.data);
        
        wx.switchTab({ url: '/pages/room/room' });
        this.setData({ joinedRoomList: app.globalData.joinedRoomList });
        this.getTabBar().hasJoinedRoom();
        this.closeCreate();
      } else if ([403, 503].includes(result.code)) {
        wx.showToast({
          title: result.message,
          icon: 'none'
        });
      } else {
        throw result;
      }
    } catch (err) {
      console.error('创建房间失败', err);
      wx.showToast({
        title: '创建房间失败',
        icon: 'error'
      });
    }

    this.setData({ createButtonLoading: false });
  },

  async refreshNotice(): Promise<void> {
    this.setData({ noticeButtonLoading: true });
    await this.getNoticeList();
    this.setData({ noticeButtonLoading: false });
  },

  onInputChange(e: WechatMiniprogram.CustomEvent): void {
    this.setData({ roomCodeInput: e.detail.value });
  },

  showJoin(): void {
    this.setData({ joinVisible: true });
  },

  closeJoin(): void {
    this.setData({ joinVisible: false, roomCodeInput: '' });
  },

  onConfigChange(e: WechatMiniprogram.CustomEvent): void {
    const label = e.currentTarget.dataset.label;
    const value = e.detail.value;

    const configDataList = this.data.configDataList;
    configDataList.find(configData => configData.label === label)!.value = value;

    this.setData({ configDataList });
  },

  showCreate(): void {
    this.setData({ createVisible: true });
    if (this.data.isInitialized) return

    const currentConfigDataList = this.data.configDataList.map(configData => ({ ...configData }));
    const configDataList = this.data.configDataList.map(configData => {
      configData.value = configData.optionList.find(option => option.value !== configData.value)!.value;
      return configData
    });

    this.setData({ configDataList });
    this.setData({
      configDataList: currentConfigDataList,
      isInitialized: true
    });
  },

  closeCreate(): void {
    this.setData({ createVisible: false });
  },

  showNotice(): void {
    this.setData({ noticeVisible: true });
  },

  closeNotice(): void {
    this.setData({ noticeVisible: false });

    if (this.data.isJoinRoom) {
      this.setData({ isJoinRoom: false });
      this.showJoin();
      this.handleJoin();
    }
  }
})