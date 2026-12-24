/**
 * camaro - UTF-8 / wide-character helpers
 *
 * Copyright (c) Camaro contributors
 * SPDX-License-Identifier: MIT
 */

#ifndef CAMARO_UTF8_HPP
#define CAMARO_UTF8_HPP

#include <stddef.h>

/**
 * Decode one UTF-8 sequence. Invalid bytes are skipped, matching pugixml's
 * decoder. Returns false when no character was decoded.
 */
static inline bool camaroDecodeUtf8(const char* data, size_t size, unsigned int& codepoint, size_t& consumed)
{
	const unsigned char* bytes = reinterpret_cast<const unsigned char*>(data);
	unsigned char lead = bytes[0];

	if (lead < 0x80)
	{
		codepoint = lead;
		consumed = 1;
		return true;
	}
	if (static_cast<unsigned int>(lead - 0xC0) < 0x20 && size >= 2 && (bytes[1] & 0xC0) == 0x80)
	{
		codepoint = ((lead & ~0xC0) << 6) | (bytes[1] & 0x3F);
		consumed = 2;
		return true;
	}
	if (static_cast<unsigned int>(lead - 0xE0) < 0x10 && size >= 3 && (bytes[1] & 0xC0) == 0x80 && (bytes[2] & 0xC0) == 0x80)
	{
		codepoint = ((lead & ~0xE0) << 12) | ((bytes[1] & 0x3F) << 6) | (bytes[2] & 0x3F);
		consumed = 3;
		return true;
	}
	if (static_cast<unsigned int>(lead - 0xF0) < 0x08 && size >= 4 && (bytes[1] & 0xC0) == 0x80 && (bytes[2] & 0xC0) == 0x80 && (bytes[3] & 0xC0) == 0x80)
	{
		codepoint = ((lead & ~0xF0) << 18) | ((bytes[1] & 0x3F) << 12) | ((bytes[2] & 0x3F) << 6) | (bytes[3] & 0x3F);
		consumed = 4;
		return true;
	}

	codepoint = 0;
	consumed = 1;
	return false;
}

static inline size_t camaroUtf8ToWideLength(const char* data, size_t size)
{
	size_t count = 0;
	size_t offset = 0;

	while (offset < size)
	{
		unsigned int codepoint = 0;
		size_t consumed = 1;
		if (camaroDecodeUtf8(data + offset, size - offset, codepoint, consumed))
			++count;
		offset += consumed;
	}

	return count;
}

/** Decode UTF-8 into a zero-terminated wide string; output must fit the decoded length + 1. */
static inline wchar_t* camaroUtf8ToWide(const char* data, size_t size, wchar_t* output)
{
	size_t offset = 0;
	wchar_t* out = output;

	while (offset < size)
	{
		unsigned int codepoint = 0;
		size_t consumed = 1;
		if (camaroDecodeUtf8(data + offset, size - offset, codepoint, consumed))
			*out++ = static_cast<wchar_t>(codepoint);
		offset += consumed;
	}

	*out = 0;
	return out;
}

static inline size_t camaroUtf8Length(unsigned int codepoint)
{
	if (codepoint < 0x80)
		return 1;
	if (codepoint < 0x800)
		return 2;
	if (codepoint < 0x10000)
		return 3;
	return 4;
}

static inline char* camaroWriteUtf8(char* out, unsigned int codepoint)
{
	if (codepoint < 0x80)
	{
		out[0] = static_cast<char>(codepoint);
		return out + 1;
	}
	if (codepoint < 0x800)
	{
		out[0] = static_cast<char>(0xC0 | (codepoint >> 6));
		out[1] = static_cast<char>(0x80 | (codepoint & 0x3F));
		return out + 2;
	}
	if (codepoint < 0x10000)
	{
		out[0] = static_cast<char>(0xE0 | (codepoint >> 12));
		out[1] = static_cast<char>(0x80 | ((codepoint >> 6) & 0x3F));
		out[2] = static_cast<char>(0x80 | (codepoint & 0x3F));
		return out + 3;
	}

	out[0] = static_cast<char>(0xF0 | (codepoint >> 18));
	out[1] = static_cast<char>(0x80 | ((codepoint >> 12) & 0x3F));
	out[2] = static_cast<char>(0x80 | ((codepoint >> 6) & 0x3F));
	out[3] = static_cast<char>(0x80 | (codepoint & 0x3F));
	return out + 4;
}

static inline size_t camaroWideToUtf8Length(const wchar_t* data, size_t size)
{
	size_t result = 0;
	for (size_t i = 0; i < size; ++i)
		result += camaroUtf8Length(static_cast<unsigned int>(data[i]));
	return result;
}

/** Encode a wide string into a zero-terminated UTF-8 buffer; output must fit the encoded length + 1. */
static inline char* camaroWideToUtf8(const wchar_t* data, size_t size, char* output)
{
	char* out = output;
	for (size_t i = 0; i < size; ++i)
		out = camaroWriteUtf8(out, static_cast<unsigned int>(data[i]));
	*out = 0;
	return out;
}

#endif
