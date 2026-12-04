using System.Text.Json;
using System.Text.Json.Serialization;
using Kestrel.Api.Engine;
using Kestrel.Api.Models;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
});

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader());
});

var app = builder.Build();
app.UseCors();

app.MapGet("/health", () => Results.Ok(new
{
    status = "healthy",
    service = "kestrel-hft-matching-kernel",
    version = L3OrderBookEngine.Version,
    runtime = ".NET 10",
    disruptorRingSlots = 65536,
    protocols = new[] { "FIX 4.4", "NASDAQ ITCH 5.0" },
    capabilities = new[] { "L3-Price-Time", "Iceberg", "IOC", "FOK", "Post-Only", "STP", "LULD-Circuit-Breaker", "SHA256-Trade-Tape" }
}));

app.MapPost("/api/v1/book/match", (MatchRequest request) =>
{
    if (string.IsNullOrWhiteSpace(request.Symbol))
    {
        return Results.BadRequest(new { error = "Symbol is required" });
    }

    var result = L3OrderBookEngine.ExecuteMatch(request);
    return Results.Ok(result);
});

app.MapPost("/api/v1/book/stress-burst", (StressBurstRequest request) =>
{
    if (request.OrderCount < 100 || request.OrderCount > 50000)
    {
        return Results.BadRequest(new { error = "OrderCount must be between 100 and 50000" });
    }

    var result = L3OrderBookEngine.ExecuteStressBurst(request);
    return Results.Ok(result);
});

app.MapPost("/api/v1/latency/tick-to-trade", (TickToTradeRequest request) =>
{
    if (request.LoadFactor < 0.05 || request.LoadFactor > 0.99)
    {
        return Results.BadRequest(new { error = "LoadFactor must be between 0.05 and 0.99" });
    }

    var result = TickToTradeLatencyEngine.Analyze(request);
    return Results.Ok(result);
});

app.MapPost("/api/v1/fix/parse", (ProtocolParseRequest request) =>
{
    if (string.IsNullOrWhiteSpace(request.Payload))
    {
        return Results.BadRequest(new { error = "Payload is required" });
    }

    var result = FixItchCodec.Parse(request);
    return Results.Ok(result);
});

app.Run();

public partial class Program;
