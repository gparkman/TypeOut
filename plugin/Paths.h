#pragma once
#include <juce_core/juce_core.h>

namespace paths
{
inline juce::File appData()
{
    return juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory).getChildFile ("TypeOut");
}
}
