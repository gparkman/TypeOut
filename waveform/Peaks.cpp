#include "waveform/Peaks.h"

juce::var peaks200 (const std::vector<float>& levels)
{
    const auto n = levels.size();
    float loudest = 0;
    for (auto v : levels) loudest = juce::jmax (loudest, v);
    juce::Array<juce::var> out;
    for (size_t i = 0; i < 200; ++i)
    {
        float top = 0;
        for (size_t at = i * n / 200; at < juce::jmin (n, juce::jmax (i * n / 200 + 1, (i + 1) * n / 200)); ++at)
            top = juce::jmax (top, levels[at]);
        out.add (loudest > 0 ? juce::jlimit (0.0f, 1.0f, top / loudest) : 0.0f);
    }
    return out;
}

bool measure (const juce::File& file, double& secs, juce::var& peaks)
{
    juce::AudioFormatManager formats;
    formats.registerBasicFormats();
    std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (file));
    if (reader == nullptr || reader->lengthInSamples <= 0 || reader->sampleRate <= 0) return false;

    juce::AudioBuffer<float> part (juce::jlimit (1, 2, (int) reader->numChannels), slicePerLevel);
    std::vector<float> levels;
    for (juce::int64 at = 0; at < reader->lengthInSamples; at += slicePerLevel)
    {
        const int n = (int) juce::jmin ((juce::int64) slicePerLevel, reader->lengthInSamples - at);
        if (! reader->read (&part, 0, n, at, true, true)) return false;
        levels.push_back (part.getMagnitude (0, n));
    }
    secs = (double) reader->lengthInSamples / reader->sampleRate;
    peaks = peaks200 (levels);
    return true;
}
