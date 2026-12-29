#pragma once
#include <juce_core/juce_core.h>

namespace paths
{
inline juce::String testing (const char* name)
{
   #if TYPEOUT_TESTING
    return juce::SystemStats::getEnvironmentVariable (name, {});
   #else
    juce::ignoreUnused (name);
    return {};
   #endif
}

inline juce::File appData()
{
    const auto test = testing ("TYPEOUT_TEST_DIR");
    return test.isNotEmpty() ? juce::File (test).getChildFile ("appdata")
                             : juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory).getChildFile ("TypeOut");
}
}
