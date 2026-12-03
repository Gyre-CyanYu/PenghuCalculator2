const app = getApp<IAppOption>();
export {}

interface TabBarComponentData {
  value: string,
  hasJoinedRoom: boolean
}

Component({
  data: {
    value: '',
    hasJoinedRoom: false
  } as TabBarComponentData,

  lifetimes: {    
    ready() {
      const value: string = getCurrentPages()[0].route.split('/')[2];
      this.setData({ value });
    }
  },

  methods: {
    hasJoinedRoom(): void {
      this.setData({ hasJoinedRoom: Boolean(app.globalData.currentRoomCode) });
    }
  }
})