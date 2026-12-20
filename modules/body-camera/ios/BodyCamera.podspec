Pod::Spec.new do |s|
  s.name           = 'BodyCamera'
  s.version        = '1.0.0'
  s.summary        = 'Body Studio camera: preview, body landmarks, level and still capture'
  s.description    = 'AVFoundation preview with Apple Vision body pose detection and CoreMotion tilt for guided progress photos'
  s.author         = ''
  s.homepage       = 'https://github.com/xe-nay/beyond'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'Vision', 'CoreMotion', 'CryptoKit', 'Photos'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = '**/*.{h,m,swift}'
end
