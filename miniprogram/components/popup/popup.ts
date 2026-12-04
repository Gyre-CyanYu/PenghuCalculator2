Component({
  options: {
    multipleSlots: true
  },

  properties: {
    visible: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    title: { type: String, value: '' },
    height: { type: String, value: '50vh' }
  },

  methods: {
    onPopupClose() {
      if (this.data.disabled) return
      
      this.setData({ visible: false });
      this.triggerEvent('close');
    }
  }
})