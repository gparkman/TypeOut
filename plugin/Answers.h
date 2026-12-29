#pragma once
#include <juce_core/juce_core.h>

inline juce::var object (std::initializer_list<std::pair<const char*, juce::var>> items)
{
    auto* o = new juce::DynamicObject();
    for (const auto& [name, value] : items)
        o->setProperty (name, value);
    return juce::var (o);
}

// Any text with a ’ or … must go through this.
inline juce::String say (const char* utf8) { return juce::String::fromUTF8 (utf8); }
