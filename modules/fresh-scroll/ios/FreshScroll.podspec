Pod::Spec.new do |s|
  s.name           = 'FreshScroll'
  s.version        = '1.0.0'
  s.summary        = 'Every scroll view starts new'
  s.description    = 'Keeps React Native from handing a closed scroll view, with what it still carries, to another screen'
  s.author         = ''
  s.homepage       = 'https://github.com/xe-nay/beyond'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m}'
end
