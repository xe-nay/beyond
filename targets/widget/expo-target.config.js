/** The Lock Screen and Dynamic Island view of a live workout. @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'widget',
  name: 'BeyondLive',
  displayName: 'Beyond',
  deploymentTarget: '16.2',
  // The supplements' pill, in points 46 and 25: made at these sizes exactly (kept outside this folder, which goes into the target whole).
  images: {
    Pill: { '2x': '../../assets/widget/pill@2x.png', '3x': '../../assets/widget/pill@3x.png' },
    PillSmall: { '2x': '../../assets/widget/pill-small@2x.png', '3x': '../../assets/widget/pill-small@3x.png' },
  },
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit', 'AppIntents'],
};
