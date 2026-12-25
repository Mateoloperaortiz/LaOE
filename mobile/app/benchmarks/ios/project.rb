# Usa xcodeproj, la misma gema que instala CocoaPods para el cliente de Expo.
require 'xcodeproj'
require 'fileutils'
out = File.expand_path(ARGV.fetch(0))
FileUtils.mkdir_p(out)
FileUtils.cp(File.join(__dir__, 'Benchmark.swift'), out)
project = Xcodeproj::Project.new(File.join(out, 'MiOEBenchmark.xcodeproj'))
target = project.new_target(:ui_test_bundle, 'MiOEBenchmark', :ios, '17.0')
target.add_file_references([project.main_group.new_file('Benchmark.swift')])
target.build_configurations.each do |config|
  config.build_settings.merge!({
    'GENERATE_INFOPLIST_FILE' => 'YES',
    'PRODUCT_BUNDLE_IDENTIFIER' => 'com.oeeafit.mioe.benchmark',
    'SWIFT_VERSION' => '5.9',
    'TARGETED_DEVICE_FAMILY' => '1,2',
    'ENABLE_USER_SCRIPT_SANDBOXING' => 'YES',
    'ENABLE_TESTABILITY' => 'YES'
  })
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.add_test_target(target)
scheme.save_as(project.path, 'MiOEBenchmark', true)
