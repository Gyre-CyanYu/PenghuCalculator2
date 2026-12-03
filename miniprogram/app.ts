import storage from 'utils/storage';

App<IAppOption>({
  globalData: {
    userData: {
      openid: '',
      avatarSrc: '',
      avatarFileID: '',
      nickname: ''
    },

    currentRoomCode: '',
    joinedRoomList: []
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
    } else {
      wx.cloud.init({ traceUser: true });
    }

    this.globalData.userData.openid = wx.getStorageSync('openid') || '';

    if (!this.globalData.userData.openid) {
      return
    }

    wx.getStorage({ key: 'userDataMap' }).then(({ data }: { data: Record<string, UserData> }) => {
      this.globalData.userData = data[this.globalData.userData.openid] ?? this.globalData.userData;
    }).catch(err => {
      console.warn('读取用户信息缓存失败', err);
    });
  },

  async getCurrentUserData(): Promise<void> {
    try {
      const { result } = await wx.cloud.callFunction({
        name: 'P2_getCurrentUserData'
      }) as CallFunctionResult<ClientDatabaseUserData>;
      
      if (![200, 201].includes(result.code)) {
        throw result;
      }

      const databaseUserData: ClientDatabaseUserData = result.data;

      this.globalData.userData.openid = databaseUserData.openid;
      this.globalData.userData.avatarSrc = databaseUserData.avatarFileID;
      this.globalData.userData.avatarFileID = databaseUserData.avatarFileID;
      this.globalData.userData.nickname = databaseUserData.nickname;

      if (databaseUserData.avatarFileID) {
        this.globalData.userData.avatarSrc = await storage.cacheImage(databaseUserData.avatarFileID, databaseUserData.avatarUrl, this.globalData.userData.avatarSrc);
      }

      try {
        const cachedOpenid: string = wx.getStorageSync('openid') || '';

        if (cachedOpenid !== this.globalData.userData.openid) {
          wx.setStorageSync('openid', this.globalData.userData.openid);
        }

        const cachedUserDataMap: Record<string, UserData> = wx.getStorageSync('userDataMap') || {};
        cachedUserDataMap[this.globalData.userData.openid] = this.globalData.userData;
        wx.setStorageSync('userDataMap', cachedUserDataMap);
      } catch (err) {
        console.warn('缓存用户信息失败', err);
      }
    } catch (err) {
      console.error('获取用户信息失败', err);
      wx.showToast({
        title: '获取用户信息失败',
        icon: 'error'
      });
    }
  }
});