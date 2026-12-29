cmake_minimum_required(VERSION 3.22)
project(TypeOut VERSION 1.0.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
add_compile_options("$<$<COMPILE_LANGUAGE:C,CXX>:/utf-8>")

include(FetchContent)
FetchContent_Declare(juce GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 9.0.7 GIT_SHALLOW TRUE)
FetchContent_Declare(webview2 URL https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.3485.44
    DOWNLOAD_NAME webview2.zip SOURCE_DIR "${CMAKE_BINARY_DIR}/nuget/Microsoft.Web.WebView2.1.0.3485.44")
FetchContent_MakeAvailable(webview2)
set(JUCE_WEBVIEW2_PACKAGE_LOCATION "${CMAKE_BINARY_DIR}/nuget")
FetchContent_MakeAvailable(juce)

file(STRINGS page-files.txt page_files)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/page-files.txt")
juce_add_binary_data(TypeOutUI NAMESPACE UI HEADER_NAME UI.h SOURCES ${page_files})

juce_add_plugin(TypeOut
    PRODUCT_NAME "TypeOut"
    COMPANY_NAME "TypeOut"
    PLUGIN_MANUFACTURER_CODE Tout
    PLUGIN_CODE Tpo1
    VST3_CATEGORIES Fx Tools
    NEEDS_WEBVIEW2 TRUE
    FORMATS VST3)
add_custom_command(TARGET TypeOut_VST3 POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${CMAKE_CURRENT_SOURCE_DIR}/LICENSE"
        "$<TARGET_FILE_DIR:TypeOut_VST3>/../Resources/LICENSE"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "${CMAKE_CURRENT_SOURCE_DIR}/THIRD_PARTY_NOTICES.txt"
        "$<TARGET_FILE_DIR:TypeOut_VST3>/../Resources/THIRD_PARTY_NOTICES.txt")
target_sources(TypeOut PRIVATE plugin/Processor.cpp export/CatchExport.cpp export/ExportKey.cpp export/ExportWatcher.cpp waveform/Peaks.cpp window/Editor.cpp window/PageFiles.cpp)
target_include_directories(TypeOut PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
target_compile_definitions(TypeOut PUBLIC JUCE_WEB_BROWSER=1 JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1 JUCE_VST3_CAN_REPLACE_VST2=0
    JUCE_USE_FLAC=0 JUCE_USE_OGGVORBIS=0 JUCE_USE_OPUS=0)
target_link_libraries(TypeOut PRIVATE TypeOutUI juce::juce_audio_utils juce::juce_gui_extra
    PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
