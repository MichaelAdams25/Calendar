// Safe bridge between the main process and the page.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('calendarApi', {
  onClockResync: (callback) => ipcRenderer.on('clock:resync', () => callback()),
  appVersion: () => ipcRenderer.invoke('app:version'), // "0.2.0" (package.json)

  // How the window opens (Settings > Layout and Startup), and full screen (also F11)
  window: {
    getStart: () => ipcRenderer.invoke('window:getStart'),
    setStart: (mode) => ipcRenderer.invoke('window:setStart', mode),
    isFullScreen: () => ipcRenderer.invoke('window:isFullScreen'),
    setFullScreen: (on) => ipcRenderer.invoke('window:setFullScreen', on),
    onFullScreen: (callback) => ipcRenderer.on('window:fullScreen', (_e, on) => callback(on)),
  },

  // To-dos and sections
  loadData: () => ipcRenderer.invoke('data:load'),
  saveData: (json) => ipcRenderer.invoke('data:save', json),

  // Reminders and the tray
  notify: (payload) => ipcRenderer.invoke('reminder:notify', payload),
  onReminderOpen: (callback) => ipcRenderer.on('reminder:open', (_e, payload) => callback(payload)),
  onCreateTask: (callback) => ipcRenderer.on('app:createTask', () => callback()),

  // Background artwork (images in the "artwork" folder next to the app)
  art: {
    list: () => ipcRenderer.invoke('art:list'),
    openFolder: () => ipcRenderer.invoke('art:openFolder'),
    rescan: () => ipcRenderer.invoke('art:rescan'), // looks at the Windows background again
    onChanged: (callback) => ipcRenderer.on('art:changed', (_e, payload) => callback(payload)),
  },

  // Weather forecast for the Days view (Open-Meteo; sends only rounded coordinates)
  weather: {
    get: (query) => ipcRenderer.invoke('weather:get', query),
  },

  // "A new version is available" (asks GitHub once a day unless the user turned it off)
  updates: {
    status: () => ipcRenderer.invoke('updates:status'),
    check: (opts) => ipcRenderer.invoke('updates:check', opts),
    setDisabled: (on) => ipcRenderer.invoke('updates:setDisabled', on),
    skip: (version) => ipcRenderer.invoke('updates:skip', version),
    open: () => ipcRenderer.invoke('updates:open'),
    install: () => ipcRenderer.invoke('updates:install'),
    seen: () => ipcRenderer.invoke('updates:seen'),
    onProgress: (callback) => ipcRenderer.on('updates:progress', (_e, p) => callback(p)),
  },

  // To-dos suggested by a helper (JSON files in the "suggestions" folder next to the app)
  suggestions: {
    list: () => ipcRenderer.invoke('suggestions:list'),
    openFolder: () => ipcRenderer.invoke('suggestions:openFolder'),
    onChanged: (callback) => ipcRenderer.on('suggestions:changed', (_e, payload) => callback(payload)),
  },

  // AI helper programs on this PC
  helpers: {
    list: () => ipcRenderer.invoke('helpers:list'),
    locate: (kind) => ipcRenderer.invoke('helpers:locate', kind),
    automatic: (kind) => ipcRenderer.invoke('helpers:automatic', kind),
  },

  // Looks for plans in the user's email (off until they switch it on)
  emailHelper: {
    status: () => ipcRenderer.invoke('emailHelper:status'),
    look: () => ipcRenderer.invoke('emailHelper:look'),
    update: (patch) => ipcRenderer.invoke('emailHelper:update', patch),
    check: (sections) => ipcRenderer.invoke('emailHelper:check', sections),
    tick: (sections) => ipcRenderer.invoke('emailHelper:tick', sections),
    onUpdate: (callback) => ipcRenderer.on('emailHelper:update', (_e, payload) => callback(payload)),
  },

  // Syncing the PC and phone through the app's own Google Drive folder (off by default)
  sync: {
    status: () => ipcRenderer.invoke('sync:status'),
    setEnabled: (on) => ipcRenderer.invoke('sync:setEnabled', on),
    pull: () => ipcRenderer.invoke('sync:pull'),
    push: (payload) => ipcRenderer.invoke('sync:push', payload),
    removeShared: () => ipcRenderer.invoke('sync:removeShared'),
    loadBase: () => ipcRenderer.invoke('sync:loadBase'),
    saveBase: (text) => ipcRenderer.invoke('sync:saveBase', text),
    record: (result) => ipcRenderer.invoke('sync:record', result),
  },

  // Google Calendar (read-only)
  google: {
    status: () => ipcRenderer.invoke('google:status'),
    events: () => ipcRenderer.invoke('google:events'),
    importClient: () => ipcRenderer.invoke('google:importClient'),
    connect: () => ipcRenderer.invoke('google:connect'),
    cancel: () => ipcRenderer.invoke('google:cancel'),
    disconnect: () => ipcRenderer.invoke('google:disconnect'),
    syncNow: () => ipcRenderer.invoke('google:syncNow'),
    push: (payload) => ipcRenderer.invoke('google:push', payload),
    removePushCalendar: (calendarId) => ipcRenderer.invoke('google:removePushCalendar', calendarId),
    openLink: (which) => ipcRenderer.invoke('google:openLink', which),
    onUpdate: (callback) => ipcRenderer.on('google:update', (_e, payload) => callback(payload)),
  },
});
