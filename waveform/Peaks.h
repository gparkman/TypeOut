#pragma once
#include <juce_audio_formats/juce_audio_formats.h>

constexpr int slicePerLevel = 1024;

juce::var peaks200 (const std::vector<float>& levels);
bool measure (const juce::File& file, double& secs, juce::var& peaks);
