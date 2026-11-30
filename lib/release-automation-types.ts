export const RELEASE_AUTOMATION_SETTINGS_KEY = "release_automation"

export interface ReleaseChannelConfig {
  enabled: boolean
  publishNews: boolean
  publishForum: boolean
  notifySubscribers: boolean
  notifyNewsletter: boolean
}

export interface ReleaseAutomationSettings {
  enabled: boolean
  newsCategoryId: string | null
  forumCategoryId: string | null
  authorUserId: string | null
  pinForumAnnouncement: boolean
  videos: ReleaseChannelConfig
  performers: ReleaseChannelConfig
  products: ReleaseChannelConfig
}

export const DEFAULT_RELEASE_AUTOMATION_SETTINGS: ReleaseAutomationSettings = {
  enabled: true,
  newsCategoryId: null,
  forumCategoryId: null,
  authorUserId: null,
  pinForumAnnouncement: false,
  videos: {
    enabled: true,
    publishNews: true,
    publishForum: true,
    notifySubscribers: true,
    notifyNewsletter: true,
  },
  performers: {
    enabled: true,
    publishNews: true,
    publishForum: true,
    notifySubscribers: true,
    notifyNewsletter: true,
  },
  products: {
    enabled: true,
    publishNews: true,
    publishForum: true,
    notifySubscribers: false,
    notifyNewsletter: true,
  },
}
