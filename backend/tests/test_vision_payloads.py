"""Unit tests for multimodal request serialization without external API calls."""

from app.integrations.anthropic_adapter import AnthropicAdapter
from app.integrations.base import ChatRequestPayload
from app.integrations.cohere_adapter import CohereAdapter
from app.integrations.gemini_adapter import GeminiAdapter
from app.integrations.openai_compatible_adapter import OpenAICompatibleAdapter


def _image_payload() -> ChatRequestPayload:
    return ChatRequestPayload(
        model_identifier="vision-test-model",
        messages=[{"role": "user", "content": "Describe this image."}],
        images=[{"mime_type": "image/png", "data_b64": "aGVsbG8="}],
    )


def test_gemini_payload_includes_inline_image_data():
    body = GeminiAdapter()._build_body(_image_payload())
    parts = body["contents"][0]["parts"]
    assert parts[0] == {"text": "Describe this image."}
    assert parts[1] == {
        "inlineData": {"mimeType": "image/png", "data": "aGVsbG8="}
    }


def test_openai_compatible_payload_includes_data_url():
    adapter = OpenAICompatibleAdapter("openai")
    messages = adapter._build_messages(_image_payload())
    content = messages[-1]["content"]
    assert content[0] == {"type": "text", "text": "Describe this image."}
    assert content[1]["type"] == "image_url"
    assert content[1]["image_url"]["url"] == "data:image/png;base64,aGVsbG8="


def test_anthropic_payload_includes_base64_image_block():
    body = AnthropicAdapter()._build_body(_image_payload())
    content = body["messages"][0]["content"]
    assert content[0] == {"type": "text", "text": "Describe this image."}
    assert content[1] == {
        "type": "image",
        "source": {
            "type": "base64",
            "media_type": "image/png",
            "data": "aGVsbG8=",
        },
    }


def test_cohere_adapter_does_not_claim_vision_support():
    assert CohereAdapter.supports_vision is False
