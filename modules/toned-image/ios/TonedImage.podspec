Pod::Spec.new do |s|
  s.name           = 'TonedImage'
  s.version        = '1.0.0'
  s.summary        = 'Recolours a picture and keeps the copy'
  s.description    = 'Applies colour matrices to a remote picture through a Core Image colour cube and caches the result'
  s.author         = ''
  s.homepage       = 'https://github.com/xe-nay/beyond'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreImage', 'UIKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = '**/*.{h,m,swift}'
end
