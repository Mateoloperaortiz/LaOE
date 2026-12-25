Pod::Spec.new do |s|
  s.name = 'OESports'
  s.version = '1.0.0'
  s.summary = 'Agenda y marcador de los equipos de la OE.'
  s.author = 'OE EAFIT'
  s.license = { :type => 'Proprietary' }
  s.homepage = 'https://oeeafit.com'
  s.source = { :git => 'https://github.com/Mateoloperaortiz/LaOE.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.frameworks = 'ActivityKit', 'WidgetKit'
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
