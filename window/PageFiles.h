#pragma once
#include "plugin/Processor.h"
#include <juce_gui_extra/juce_gui_extra.h>

// What the window's page can load. No path the page sends ever reaches the disk.
std::optional<juce::WebBrowserComponent::Resource> pageFile (const juce::String& url, const Processor&);
