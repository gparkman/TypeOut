#include "plugin/Processor.h"
#include "window/PageFiles.h"
#include "plugin/Paths.h"
#include "export/ExportKey.h"
#include <juce_gui_extra/juce_gui_extra.h>

namespace
{
const juce::Colour pageColour (0xff3b444b);

struct Web : juce::WebBrowserComponent
{
    using WebBrowserComponent::WebBrowserComponent;

    bool pageAboutToLoad (const juce::String& url) override { return url == getResourceProviderRoot(); }

    void paint (juce::Graphics& g) override
    {
        WebBrowserComponent::paint (g);
        g.fillAll (pageColour); // JUCE paints white until WebView2 is up
    }
};

class Editor : public juce::AudioProcessorEditor, private juce::Timer
{
public:
    explicit Editor (Processor& p) : AudioProcessorEditor (p), processor (p), seen (p.lastEvent())
    {
        const auto options = browserOptions();
        if (juce::WebBrowserComponent::areOptionsSupported (options))
        {
            web = std::make_unique<Web> (options);
            addAndMakeVisible (*web);
            web->goToURL (juce::WebBrowserComponent::getResourceProviderRoot());
            startTimerHz (10);
        }

        const auto* screen = juce::Desktop::getInstance().getDisplays().getPrimaryDisplay();
        const auto room = screen != nullptr ? screen->userBounds.toNearestInt() : juce::Rectangle<int> (1920, 1080);
        setResizable (false, false);
        setSize (juce::jlimit (860, 1080, room.getWidth() - 80), juce::jlimit (600, 778, room.getHeight() - 120));
    }

    void paint (juce::Graphics& g) override
    {
        g.fillAll (pageColour);
        if (web == nullptr)
        {
            g.setColour (juce::Colours::white);
            g.setFont (juce::FontOptions (17.0f));
            g.drawText ("Install the Microsoft Edge WebView2 Runtime, then reopen TypeOut", getLocalBounds().reduced (20), juce::Justification::centred);
        }
    }

    void resized() override
    {
        if (web != nullptr) web->setBounds (getLocalBounds());
    }

private:
    using Args = juce::Array<juce::var>;
    using Done = juce::WebBrowserComponent::NativeFunctionCompletion;

    juce::WebBrowserComponent::Options browserOptions()
    {
        using Options = juce::WebBrowserComponent::Options;
        const juce::var nothing = object ({}), wrong = object ({ { "error", "Something went wrong, try again" } });

        return Options{}
            .withBackend (Options::Backend::webview2)
            .withWinWebView2Options (Options::WinWebView2{}
                .withUserDataFolder (paths::appData().getChildFile ("WebView2"))
                .withStatusBarDisabled()
                .withBuiltInErrorPageDisabled()
                .withBackgroundColour (pageColour))
            .withKeepPageLoadedWhenBrowserIsHidden()
            .withNativeIntegrationEnabled()
            .withResourceProvider ([this] (const juce::String& path) { return pageFile (path, processor); })
            .withNativeFunction ("getState", [this] (const Args&, Done done) { done (processor.state()); })
            .withNativeFunction ("arm", [this, nothing, wrong] (const Args& a, Done done)
            {
                if (a.size() != 1 || ! a[0].isBool()) return done (wrong);
                processor.arm (a[0]);
                done (nothing);
            })
            .withNativeFunction ("removeBeat", [this, nothing] (const Args&, Done done) { processor.removeBeat(); done (nothing); })
            .withNativeFunction ("saveDraft", [this, nothing, wrong] (const Args& a, Done done)
            {
                if (a.size() != 1) return done (wrong);
                processor.saveDraft (a[0]);
                done (nothing);
            })
            .withNativeFunction ("exportKey", [this, nothing] (const Args&, Done done)
            {
                if (auto* peer = getPeer())
                    pressExportKey (peer->getNativeHandle());
                done (nothing);
            });
    }

    void timerCallback() override
    {
        for (const auto& event : processor.eventsAfter (seen))
        {
            seen = event.seq;
            web->emitEventIfBrowserIsVisible (event.name, event.data);
        }
        if (const auto live = processor.liveExport(); ! live.isVoid())
            web->emitEventIfBrowserIsVisible ("exporting", live);
    }

    Processor& processor;
    juce::int64 seen;
    std::unique_ptr<Web> web;
};
}

juce::AudioProcessorEditor* Processor::createEditor() { return new Editor (*this); }
