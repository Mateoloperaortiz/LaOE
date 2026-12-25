Pod::Spec.new do |s|
  s.name = 'OEWallet'
  s.version = '1.0.0'
  s.summary = 'Presenta el carnet de la OE con PassKit.'
  s.author = 'OE EAFIT'
  s.license = { :type => 'Proprietary' }
  s.homepage = 'https://oeeafit.com'
  s.source = { :git => 'https://github.com/Mateoloperaortiz/LaOE.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.frameworks = 'PassKit'
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
